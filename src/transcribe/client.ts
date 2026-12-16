import type { TranscribeJob, WhisperChunk, WhisperModelId, WorkerMessage } from './models';

export type TranscribeProgress =
  | { stage: 'loading'; file: string; loaded: number; total: number }
  | { stage: 'running'; device: 'webgpu' | 'wasm' };

/** Talks to the Whisper worker. One worker per side panel, created lazily. */
export class WhisperClient {
  private worker: Worker | null = null;
  private nextJob = 1;

  private getWorker(): Worker {
    this.worker ??= new Worker(new URL('./whisper.worker.ts', import.meta.url), {
      type: 'module',
    });
    return this.worker;
  }

  transcribe(
    audio: Float32Array,
    model: WhisperModelId,
    onProgress: (progress: TranscribeProgress) => void,
    prompt = '',
  ): Promise<WhisperChunk[]> {
    const worker = this.getWorker();
    const jobId = this.nextJob;
    this.nextJob += 1;
    return new Promise((resolve, reject) => {
      const onMessage = (event: MessageEvent<WorkerMessage>) => {
        const message = event.data;
        if (message.jobId !== jobId) return;
        switch (message.type) {
          case 'loading':
            onProgress({ stage: 'loading', file: message.file, loaded: message.loaded, total: message.total });
            return;
          case 'running':
            onProgress({ stage: 'running', device: message.device });
            return;
          case 'done':
            worker.removeEventListener('message', onMessage);
            resolve(message.chunks);
            return;
          case 'error':
            worker.removeEventListener('message', onMessage);
            reject(new Error(message.error));
            return;
        }
      };
      worker.addEventListener('message', onMessage);
      const job: TranscribeJob = { type: 'transcribe', jobId, model, audio, ...(prompt === '' ? {} : { prompt }) };
      worker.postMessage(job, [audio.buffer]);
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}
