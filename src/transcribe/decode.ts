/** Whisper expects 16 kHz mono. */
export const SAMPLE_RATE = 16_000;

/** Decodes a recording (WebM/Opus) to 16 kHz mono samples. */
export async function decodeToMono16k(blob: Blob): Promise<Float32Array> {
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  try {
    const buffer = await context.decodeAudioData(await blob.arrayBuffer());
    if (buffer.numberOfChannels === 1) return buffer.getChannelData(0);
    const mono = new Float32Array(buffer.length);
    for (let c = 0; c < buffer.numberOfChannels; c += 1) {
      const channel = buffer.getChannelData(c);
      for (let i = 0; i < channel.length; i += 1) {
        mono[i] = (mono[i] ?? 0) + (channel[i] ?? 0) / buffer.numberOfChannels;
      }
    }
    return mono;
  } finally {
    void context.close();
  }
}

/** True if the samples are all (near) silence: nothing worth transcribing. */
export function isSilent(samples: Float32Array, threshold = 0.005): boolean {
  for (const sample of samples) if (Math.abs(sample) > threshold) return false;
  return true;
}
