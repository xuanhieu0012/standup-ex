import type { TimedWord } from '@/shared/attribution';
import type { WhisperChunk } from './models';

/** Whisper's tokens for silence and noise, which are not speech. */
const NON_SPEECH = /^\s*[[(].*[\])]\s*$/;

/**
 * Turns Whisper word chunks (seconds into the recording) into words with
 * clock times, given when the recording started (epoch ms).
 */
export function chunksToWords(chunks: readonly WhisperChunk[], startedAt: number): TimedWord[] {
  const words: TimedWord[] = [];
  for (const chunk of chunks) {
    const text = chunk.text.trim();
    if (text === '' || NON_SPEECH.test(text)) continue;
    const [start, end] = chunk.timestamp;
    const startMs = startedAt + Math.round(start * 1000);
    const endMs = startedAt + Math.round((end ?? start + 0.3) * 1000);
    words.push({ text, start: startMs, end: Math.max(endMs, startMs) });
  }
  return words;
}
