import type { TimedWord } from '@/shared/attribution';

/**
 * Whisper sometimes gets stuck and writes the same word or phrase over and
 * over ("I. I. I. I." or "P -P -P -P"), usually on noise or a long pause.
 * A person almost never says the same thing four times in a row, so such
 * runs are dropped.
 */

const MAX_PHRASE = 4;
const MIN_REPEATS = 4;

function key(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

/** Index ranges [from, to) of word runs that repeat one phrase. */
function loopRanges(keys: readonly string[]): [number, number][] {
  const ranges: [number, number][] = [];
  let i = 0;
  while (i < keys.length) {
    let found: [number, number] | null = null;
    for (let n = 1; n <= MAX_PHRASE && !found; n++) {
      let repeats = 1;
      while (
        i + (repeats + 1) * n <= keys.length &&
        keys.slice(i + repeats * n, i + (repeats + 1) * n).join(' ') === keys.slice(i, i + n).join(' ')
      ) {
        repeats++;
      }
      if (repeats >= MIN_REPEATS && keys.slice(i, i + n).some((k) => k !== '')) found = [i, i + repeats * n];
    }
    if (found) {
      ranges.push(found);
      i = found[1];
    } else {
      i++;
    }
  }
  return ranges;
}

/** How many words are in repeated runs. */
export function loopedWordCount(words: readonly TimedWord[]): number {
  return loopRanges(words.map((w) => key(w.text))).reduce((sum, [from, to]) => sum + to - from, 0);
}

/** The words with repeated runs taken out. */
export function dropLoops(words: readonly TimedWord[]): TimedWord[] {
  const drop = new Set<number>();
  for (const [from, to] of loopRanges(words.map((w) => key(w.text)))) {
    for (let i = from; i < to; i++) drop.add(i);
  }
  return words.filter((_, i) => !drop.has(i));
}
