/**
 * Word-level helpers for Meet's live captions.
 *
 * Meet rewrites a caption block while someone talks: it adds words, fixes
 * earlier ones ("Day." becomes "Day I was"), changes punctuation and case,
 * inserts words ("sorry" becomes "Oh sorry,") and drops old lines from the
 * start of a long turn. Comparing characters breaks on the first changed
 * comma, so these compare words, ignoring case and punctuation, and treat
 * near-identical spellings ("Samantha" / "Sammantha") as the same word.
 */

function key(word: string): string {
  return word.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function words(text: string): string[] {
  return text.split(/\s+/).filter((w) => w !== '');
}

function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(
        (row[j] ?? 0) + 1,
        (next[j - 1] ?? 0) + 1,
        (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    row = next;
  }
  return row[b.length] ?? 0;
}

function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4) return false;
  return editDistance(a, b) <= Math.max(1, Math.floor(Math.min(a.length, b.length) / 4));
}

/** Length of the longest common subsequence of two word lists. */
function commonWords(a: readonly string[], b: readonly string[]): number {
  let row = new Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    const next = [0];
    for (let j = 1; j <= b.length; j++) {
      next[j] = sameWord(x, b[j - 1] ?? '') ? (row[j - 1] ?? 0) + 1 : Math.max(row[j] ?? 0, next[j - 1] ?? 0);
    }
    row = next;
  }
  return row[b.length] ?? 0;
}

/** At most this many words are compared, to keep long turns cheap. */
const WINDOW = 40;
/** Share of the earlier words that must reappear for a rewrite. */
const MIN_SHARED = 0.6;

/** True when `head` reads as a rewrite of `tail` (and maybe more). */
function rewrites(tail: readonly string[], head: readonly string[], minShared = MIN_SHARED): boolean {
  const [t0] = tail;
  const [h0, h1] = head;
  if (t0 === undefined || h0 === undefined) return false;
  // Both must start in the same place, give or take a word Meet added at
  // the start ("Day I was" / "Oh, day I was").
  const aligned = sameWord(t0, h0) || (h1 !== undefined && sameWord(t0, h1));
  if (!aligned) return false;
  const t = tail.slice(0, WINDOW);
  const h = head.slice(0, t.length + 3);
  return commonWords(t, h) >= Math.max(1, Math.ceil(minShared * t.length));
}

/**
 * Combines what a caption block said before with what it says now.
 *
 * - Grown or corrected text: take the new text.
 * - Meet dropped old lines from the start of a long turn: keep the old start
 *   and continue with the new text from where it picks up.
 * - Text already contained in what we have (a re-render): keep it.
 * - Anything else continues the turn, so append it.
 */
export function mergeCaptionText(previous: string, next: string): string {
  if (previous === '') return next;
  if (next === '') return previous;
  const prevWords = words(previous);
  const nextWords = words(next);
  const prevKeys = prevWords.map(key);
  const nextKeys = nextWords.map(key);

  for (let j = 0; j < prevKeys.length; j++) {
    if (rewrites(prevKeys.slice(j), nextKeys)) {
      return [...prevWords.slice(0, j), ...nextWords].join(' ');
    }
  }
  if (commonWords(nextKeys.slice(-WINDOW), prevKeys.slice(-WINDOW - 10)) >= Math.ceil(0.8 * Math.min(nextKeys.length, WINDOW))) {
    return previous;
  }
  return `${previous} ${next}`;
}

/**
 * Cleans up a caption line that holds the same sentence over and over, each
 * copy a little longer (what an older version of the merge stored when Meet
 * corrected an early word): "Day. I was Day I was attempting Day I was
 * attempting to upgrade…" becomes the last, complete copy.
 */
export function collapseRepeats(text: string): string {
  const all = words(text);
  const keys = all.map(key);
  if (keys.length < 6) return text;

  // Where each copy starts: the turn's opening words again, with what came
  // before reappearing (mostly) in what follows.
  const starts = [0];
  for (let i = 1; i < keys.length; i++) {
    const opens = sameWord(keys[i] ?? '', keys[0] ?? '') || sameWord(keys[i] ?? '', keys[1] ?? '');
    // Stricter than live merging: a speaker may well repeat a phrase.
    if (opens && rewrites(keys.slice(starts.at(-1) ?? 0, i), keys.slice(i), 0.8)) starts.push(i);
  }
  if (starts.length < 2) return text;
  const last = starts.at(-1) ?? 0;
  return all.slice(last).join(' ');
}
