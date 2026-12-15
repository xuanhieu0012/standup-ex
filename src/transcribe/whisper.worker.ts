/**
 * Runs Whisper on this device (WebGPU if available, else WebAssembly) with
 * Transformers.js. The model is downloaded from Hugging Face once and kept in
 * the browser cache; audio never leaves the device.
 */
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import type { TranscribeJob, WhisperChunk, WorkerMessage, WhisperModelId } from './models';

// Use the ONNX Runtime binary bundled with the extension: extension pages may
// not load code from a CDN. (Its JavaScript glue is already in this bundle.)
const onnx = env.backends.onnx;
if (onnx.wasm) {
  onnx.wasm.wasmPaths = { wasm: new URL(ortWasmUrl, self.location.origin).href };
  // No cross-origin isolation in an extension page, so no threads.
  onnx.wasm.numThreads = 1;
}
env.allowLocalModels = false;

const post = (message: WorkerMessage) => {
  self.postMessage(message);
};

let loaded: { model: WhisperModelId; device: 'webgpu' | 'wasm'; asr: AutomaticSpeechRecognitionPipeline } | null = null;

async function hasWebGpu(): Promise<boolean> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
  if (!gpu) return false;
  try {
    return (await gpu.requestAdapter()) !== null;
  } catch {
    return false;
  }
}

async function load(model: WhisperModelId, jobId: number) {
  if (loaded?.model === model) return loaded;
  const device = (await hasWebGpu()) ? 'webgpu' : 'wasm';
  const asr: AutomaticSpeechRecognitionPipeline = await pipeline('automatic-speech-recognition', model, {
    device,
    dtype: device === 'webgpu' ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8',
    progress_callback: (info: unknown) => {
      const p = info as { status?: string; file?: string; loaded?: number; total?: number };
      if (p.status === 'progress' && p.file !== undefined) {
        post({ type: 'loading', jobId, file: p.file, loaded: p.loaded ?? 0, total: p.total ?? 0 });
      }
    },
  });
  loaded = { model, device, asr };
  return loaded;
}

async function run(job: TranscribeJob): Promise<void> {
  try {
    const { asr, device } = await load(job.model, job.jobId);
    post({ type: 'running', jobId: job.jobId, device });
    const output: unknown = await asr(job.audio, {
      return_timestamps: 'word',
      chunk_length_s: 30,
      stride_length_s: 5,
    });
    const result: unknown = Array.isArray(output) ? output[0] : output;
    const chunks =
      typeof result === 'object' && result !== null && 'chunks' in result && Array.isArray(result.chunks)
        ? (result.chunks as WhisperChunk[])
        : [];
    post({ type: 'done', jobId: job.jobId, chunks });
  } catch (error: unknown) {
    post({
      type: 'error',
      jobId: job.jobId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

// One job at a time: the model is large and jobs come one after the other.
let queue = Promise.resolve();
self.addEventListener('message', (event: MessageEvent<TranscribeJob>) => {
  const job = event.data;
  queue = queue.then(() => run(job));
});
