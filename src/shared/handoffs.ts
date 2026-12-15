/**
 * Standup hand-offs: whoever runs the standup says the next person's name
 * ("Mike." … "Ryan, go ahead."), and that person talks until the next name is
 * called. This needs only the transcript and the participant list, so it works
 * even when Meet's speaking highlight is wrong.
 */

import type { TimedWord } from './attribution';

export interface Handoff {
  /** Participant the turn was handed to (as listed in the meeting). */
  speaker: string;
  /** Epoch ms: the turn starts after the call. */
  start: number;
  /** Epoch ms: when the next turn was handed over (or Infinity). */
  end: number;
  /** True when the name was only heard, not matched to the participant list. */
  guessed: boolean;
}

export interface HandoffResult {
  handoffs: Handoff[];
  /** Indexes of the words that were the call itself ("Mike."), not content. */
  callWords: Set<number>;
}

/** A pause this long also ends a sentence. */
const SENTENCE_GAP_MS = 700;
/** The called person needs a moment to unmute and start. */
const MIN_PAUSE_AFTER_MS = 1000;
/** A call is a short sentence: "Mike.", "Ryan, go ahead.", "Over to you, Ana." */
const MAX_CALL_WORDS = 5;

/** Words a sentence cannot end on: "I had a discussion with. Nicole." is one sentence. */
const DANGLING = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'with', 'to', 'for', 'of', 'on', 'in', 'at', 'by',
  'from', 'about', 'into', 'onto', 'than', 'that', 'my', 'our', 'his', 'her', 'their', 'your',
  'is', 'was', 'were', 'are', 'be', 'like', 'also', 'so', 'then',
]);

/** Short words that are never a name when heard on their own. */
const NOT_NAMES = new Set([
  'okay', 'ok', 'yes', 'yeah', 'yep', 'no', 'nope', 'thanks', 'thank', 'you', 'sure', 'right',
  'cool', 'alright', 'good', 'great', 'perfect', 'awesome', 'nice', 'next', 'go', 'ahead',
  'today', 'yesterday', 'tomorrow', 'blockers', 'blocker', 'nothing', 'none', 'sorry', 'hello',
  'hi', 'hey', 'bye', 'so', 'um', 'uh', 'hmm', 'well', 'anyway', 'anyone', 'everyone', 'who',
  'what', 'me', 'i', 'mine', 'done', 'that', 'it', 'all', 'and', 'the', 'over', 'up', 'now',
]);

/** Words that may sit around a name in a call. */
const CALL_FILLER = new Set([
  'go', 'ahead', 'over', 'to', 'you', "you're", 'up', 'next', 'please', 'and', 'then', 'how',
  'about', 'what', 'over', 'your', 'turn', 'want', 'wanna', 'start', 'ok', 'okay', 'alright',
  'cool', 'thanks', 'thank', 'great', 'so', 'let', "let's", 'hear', 'from', 'is', 'who', 'are',
]);

function norm(word: string): string {
  return word.toLowerCase().replace(/[^\p{L}']/gu, '');
}

function endsSentence(word: string): boolean {
  return /[.?!]["')\]]*$/.test(word.trim());
}

export function levenshtein(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0] ?? 0;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j] ?? 0;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(above + 1, (row[j - 1] ?? 0) + 1, diagonal + cost);
      diagonal = above;
    }
  }
  return row[b.length] ?? 0;
}

/** Consonants with doubles collapsed: "Munkith" and "Monket" → "mnkth" / "mnkt". */
function skeleton(word: string): string {
  return word
    .replace(/[aeiouy']/g, '')
    .replace(/(.)\1+/g, '$1');
}

/** Does a heard word sound like this first name? Whisper often misspells names. */
export function soundsLike(heard: string, name: string): boolean {
  const h = norm(heard);
  const n = norm(name);
  if (h.length < 2 || n.length < 2) return false;
  if (h === n) return true;
  if (!h.startsWith(n.charAt(0))) return false;
  const allowed = n.length <= 3 ? 0 : n.length === 4 ? 1 : Math.floor(n.length * 0.4);
  if (levenshtein(h, n) <= allowed) return true;
  const hs = skeleton(h);
  const ns = skeleton(n);
  return ns.length >= 3 && levenshtein(hs, ns) <= 1;
}

/** Splits words into sentences by punctuation and pauses. */
function sentences(words: readonly TimedWord[]): number[][] {
  const out: number[][] = [];
  let current: number[] = [];
  words.forEach((word, i) => {
    const previous = words[i - 1];
    if (current.length > 0 && previous && word.start - previous.end > SENTENCE_GAP_MS) {
      out.push(current);
      current = [];
    }
    current.push(i);
    if (endsSentence(word.text)) {
      out.push(current);
      current = [];
    }
  });
  if (current.length > 0) out.push(current);
  return out;
}

/** Which participant this word names, if any (first name, or the full name). */
function matchParticipant(
  word: string,
  participants: readonly string[],
): string | null {
  const exact = participants.find((p) => norm(p.split(/\s+/)[0] ?? '') === norm(word));
  if (exact) return exact;
  const close = participants.filter((p) => soundsLike(word, p.split(/\s+/)[0] ?? ''));
  if (close.length === 1) return close[0] ?? null;
  if (close.length > 1) {
    // The closest spelling wins, if it is clearly closest.
    const scored = close
      .map((p) => ({ p, d: levenshtein(norm(word), norm(p.split(/\s+/)[0] ?? '')) }))
      .sort((a, b) => a.d - b.d);
    const [first, second] = scored;
    if (first && second && first.d < second.d) return first.p;
  }
  return null;
}

function capitalise(word: string): string {
  const w = norm(word);
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/**
 * Finds the names called out between updates, and the turns they start.
 *
 * @param participants the others in the meeting (not you)
 * @param selfName your own name: when you are called, the turn is yours (on
 *   your mic), so the tab recording gets no speaker for it.
 */
export function findHandoffs(
  words: readonly TimedWord[],
  participants: readonly string[],
  selfName = '',
): HandoffResult {
  const calls: { speaker: string | null; at: number; guessed: boolean; indexes: number[] }[] = [];
  const selfFirst = norm(selfName.split(/\s+/)[0] ?? '');

  for (const sentence of sentences(words)) {
    if (sentence.length > MAX_CALL_WORDS) continue;
    const firstIndex = sentence[0] ?? 0;
    const lastIndex = sentence.at(-1) ?? 0;
    const before = words[firstIndex - 1];
    const last = words[lastIndex];
    const after = words[lastIndex + 1];
    if (!last) continue;
    // "… a discussion with. Nicole." continues the sentence before it.
    if (before && DANGLING.has(norm(before.text)) && firstIndex > 0 && last.start - before.end < 3000) {
      continue;
    }
    // The person called needs a moment to unmute.
    if (after && after.start - last.end < MIN_PAUSE_AFTER_MS) continue;

    const tokens = sentence.map((i) => ({ i, w: norm(words[i]?.text ?? '') }));
    const others = tokens.filter((t) => !CALL_FILLER.has(t.w));
    if (others.length !== 1) continue;
    const candidate = others[0];
    if (!candidate || candidate.w.length < 2 || NOT_NAMES.has(candidate.w)) continue;

    const at = last.end;
    const indexes = [...sentence];
    if (selfFirst !== '' && soundsLike(candidate.w, selfFirst)) {
      calls.push({ speaker: null, at, guessed: false, indexes });
      continue;
    }
    if (participants.length > 0) {
      const speaker = matchParticipant(candidate.w, participants);
      if (speaker) calls.push({ speaker, at, guessed: false, indexes });
    } else {
      // No participant list: trust only a capitalised one-word sentence.
      const raw = words[candidate.i]?.text.trim() ?? '';
      if (sentence.length === 1 && /^\p{Lu}/u.test(raw)) {
        calls.push({ speaker: capitalise(raw), at, guessed: true, indexes });
      }
    }
  }

  const handoffs: Handoff[] = [];
  const callWords = new Set<number>();
  calls.forEach((call, k) => {
    for (const i of call.indexes) callWords.add(i);
    if (call.speaker === null) return; // you: your mic has your words
    const end = calls[k + 1]?.at ?? Infinity;
    const previous = handoffs.at(-1);
    // Calling the person who is already talking just extends their turn.
    if (previous?.speaker === call.speaker && previous.end === call.at) {
      previous.end = end;
      return;
    }
    handoffs.push({ speaker: call.speaker, start: call.at, end, guessed: call.guessed });
  });
  return { handoffs, callWords };
}

/**
 * Who spoke before the first name was called: the one participant nobody
 * called, if there is exactly one (standups usually start with whoever
 * volunteers first).
 */
export function openingSpeaker(
  handoffs: readonly Handoff[],
  participants: readonly string[],
): string | null {
  const called = new Set(handoffs.map((h) => h.speaker));
  const uncalled = participants.filter((p) => !called.has(p));
  return uncalled.length === 1 ? (uncalled[0] ?? null) : null;
}
