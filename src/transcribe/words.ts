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

/**
 * Whisper sometimes loops on a phrase ("I'll just go ahead and I'll just go
 * ahead and …"). A phrase repeated back to back three or more times is kept
 * once.
 */
export function collapseRepeats(words: readonly TimedWord[], maxPhrase = 8): TimedWord[] {
  const key = (w: TimedWord | undefined) => (w?.text ?? '').toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
  const out: TimedWord[] = [];
  let i = 0;
  while (i < words.length) {
    let skipped = false;
    for (let size = 1; size <= maxPhrase && !skipped; size++) {
      let repeats = 1;
      while (i + (repeats + 1) * size <= words.length) {
        let same = true;
        for (let k = 0; k < size && same; k++) {
          same = key(words[i + k]) !== '' && key(words[i + k]) === key(words[i + repeats * size + k]);
        }
        if (!same) break;
        repeats++;
      }
      if (repeats >= 3) {
        out.push(...words.slice(i, i + size));
        i += repeats * size;
        // …and a last, cut-off copy ("I'll just go ahead.").
        let k = 0;
        while (k < size && i + k < words.length && key(words[i + k]) === key(words[i - size + k])) k++;
        if (k >= Math.min(2, size)) i += k;
        skipped = true;
      }
    }
    if (!skipped) {
      const word = words[i];
      if (word) out.push(word);
      i++;
    }
  }
  return out;
}
