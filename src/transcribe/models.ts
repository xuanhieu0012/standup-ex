/** Whisper models that run in the browser and give word timestamps. */
export const WHISPER_MODELS = [
  { id: 'Xenova/whisper-tiny.en', label: 'Fast (tiny, ~40 MB)' },
  { id: 'Xenova/whisper-base.en', label: 'Balanced (base, ~80 MB)' },
  { id: 'Xenova/whisper-small.en', label: 'Accurate (small, ~250 MB)' },
] as const;

export type WhisperModelId = (typeof WHISPER_MODELS)[number]['id'];

export const DEFAULT_MODEL: WhisperModelId = 'Xenova/whisper-base.en';

export function isWhisperModelId(value: string): value is WhisperModelId {
  return WHISPER_MODELS.some((model) => model.id === value);
}

/** Messages to the transcription worker. */
export interface TranscribeJob {
  type: 'transcribe';
  jobId: number;
  model: WhisperModelId;
  /** 16 kHz mono samples. */
  audio: Float32Array;
  /** Names and terms to prime Whisper with (spelled as wanted). */
  prompt?: string;
}

/** Messages from the transcription worker. */
export type WorkerMessage =
  | { type: 'loading'; jobId: number; file: string; loaded: number; total: number }
  | { type: 'running'; jobId: number; device: 'webgpu' | 'wasm' }
  | { type: 'done'; jobId: number; chunks: WhisperChunk[] }
  | { type: 'error'; jobId: number; error: string };

/** A word from Whisper: seconds from the start of the audio. */
export interface WhisperChunk {
  text: string;
  timestamp: [number, number | null];
}
