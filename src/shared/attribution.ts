/**
 * Puts names on Whisper's words.
 *
 * Inputs:
 * - words from the tab recording (everyone except you), with times,
 * - words from your microphone (always you),
 * - a timeline of who Meet marked as speaking (captions labels and/or the
 *   active-speaker highlight).
 *
 * Each tab word gets the speaker who was marked during that word, after
 * shifting the timeline back by the marker's typical delay. Words are grouped
 * into turns. A turn is "uncertain" when the timeline was ambiguous: nobody
 * or several people marked, or a speaker change in the middle of it.
 */

import type { Handoff } from './handoffs';
import type { SpeakerInterval } from './timeline';
import type { TranscriptSegment } from './transcript';

export interface TimedWord {
  text: string;
  /** Epoch ms. */
  start: number;
  end: number;
}

export interface Turn {
  speaker: string;
  text: string;
  start: number;
  end: number;
  /** 0..1: how clearly the timeline pointed at this speaker. */
  confidence: number;
  uncertain: boolean;
  source: 'mic' | 'tab';
}

export const UNKNOWN_SPEAKER = 'Unknown speaker';

export interface AttributionOptions {
  /** How late Meet's markers are compared with the audio, per source. */
  lagMs: Record<SpeakerInterval['source'], number>;
  /** A pause longer than this starts a new turn. */
  maxGapMs: number;
  /** Turns below this confidence are flagged for review. */
  uncertainBelow: number;
  /** A word with no marker this close in time stays unknown. */
  nearestWithinMs: number;
  /** Words are treated as at least this long when measuring overlap. */
  minWordMs: number;
}

export const DEFAULT_OPTIONS: AttributionOptions = {
  lagMs: { indicator: 300, captions: 600 },
  maxGapMs: 1500,
  uncertainBelow: 0.6,
  nearestWithinMs: 1000,
  minWordMs: 200,
};

interface WordGuess {
  word: TimedWord;
  speaker: string | null;
  confidence: number;
}

function overlap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

/** Which speaker the timeline points at during one word, and how clearly. */
export function guessSpeaker(
  word: TimedWord,
  intervals: readonly SpeakerInterval[],
  options: AttributionOptions = DEFAULT_OPTIONS,
): { speaker: string | null; confidence: number } {
  const mid = (word.start + word.end) / 2;
  const half = Math.max(word.end - word.start, options.minWordMs) / 2;

  const scoreBy = (source: SpeakerInterval['source']) => {
    const lag = options.lagMs[source];
    const from = mid - half + lag;
    const to = mid + half + lag;
    const scores = new Map<string, number>();
    for (const i of intervals) {
      if (i.source !== source) continue;
      const o = overlap(from, to, i.start, i.end);
      if (o > 0) scores.set(i.speaker, (scores.get(i.speaker) ?? 0) + o);
    }
    return { scores, windowMs: to - from };
  };

  // Captions labels are preferred whenever they cover this moment.
  let { scores, windowMs } = scoreBy('captions');
  if (scores.size === 0) ({ scores, windowMs } = scoreBy('indicator'));

  if (scores.size === 0) {
    // Nobody marked: borrow the closest marker, with low confidence.
    let best: { speaker: string; distance: number } | null = null;
    for (const i of intervals) {
      const t = mid + options.lagMs[i.source];
      const distance = t < i.start ? i.start - t : t > i.end ? t - i.end : 0;
      if (distance <= options.nearestWithinMs && (!best || distance < best.distance)) {
        best = { speaker: i.speaker, distance };
      }
    }
    return best ? { speaker: best.speaker, confidence: 0.3 } : { speaker: null, confidence: 0 };
  }

  let bestSpeaker = '';
  let bestScore = 0;
  let total = 0;
  for (const [speaker, score] of scores) {
    total += score;
    if (score > bestScore) {
      bestScore = score;
      bestSpeaker = speaker;
    }
  }
  const dominance = bestScore / total; // 1 when only one person was marked
  const coverage = Math.min(1, bestScore / windowMs); // 1 when marked throughout
  return { speaker: bestSpeaker, confidence: dominance * (0.5 + 0.5 * coverage) };
}

/**
 * Indicator flicker: a run of one or two words given to someone else between
 * two runs of the same speaker, lasting under `maxMs`, is folded back into
 * that speaker (and marked less certain).
 */
function smoothBlips(guesses: WordGuess[], maxMs = 700): void {
  let i = 0;
  while (i < guesses.length) {
    let j = i;
    while (j + 1 < guesses.length && guesses[j + 1]?.speaker === guesses[i]?.speaker) j++;
    const before = guesses[i - 1];
    const after = guesses[j + 1];
    const first = guesses[i];
    const last = guesses[j];
    if (
      before && after && first && last &&
      before.speaker !== null &&
      before.speaker === after.speaker &&
      j - i + 1 <= 2 &&
      last.word.end - first.word.start < maxMs
    ) {
      for (let k = i; k <= j; k++) {
        const g = guesses[k];
        if (g) {
          g.speaker = before.speaker;
          g.confidence = Math.min(g.confidence, 0.5);
        }
      }
    }
    i = j + 1;
  }
}

function joinWords(words: readonly TimedWord[]): string {
  return words
    .map((w) => w.text.trim())
    .filter((t) => t !== '')
    .join(' ')
    .replace(/\s+([,.!?;:])/g, '$1');
}

function toTurn(
  guesses: readonly WordGuess[],
  speaker: string,
  source: Turn['source'],
  options: AttributionOptions,
  speakerChanged: boolean,
): Turn {
  const words = guesses.map((g) => g.word);
  const confidence = guesses.reduce((sum, g) => sum + g.confidence, 0) / guesses.length;
  return {
    speaker,
    text: joinWords(words),
    start: words[0]?.start ?? 0,
    end: words.at(-1)?.end ?? 0,
    confidence,
    uncertain:
      speaker === UNKNOWN_SPEAKER || confidence < options.uncertainBelow || speakerChanged,
    source,
  };
}

/** Turns handed over by name ("Mike." … "Ryan."), and who spoke first. */
export interface HandoffHints {
  handoffs: readonly Handoff[];
  /** Best guess for whoever spoke before the first name was called. */
  opening: string | null;
}

function coveredByCaptions(
  word: TimedWord,
  intervals: readonly SpeakerInterval[],
  options: AttributionOptions,
): boolean {
  const lag = options.lagMs.captions;
  return intervals.some(
    (i) => i.source === 'captions' && i.start <= word.end + lag && i.end >= word.start + lag,
  );
}

/**
 * Hand-offs beat Meet's speaking highlight (which can stick on one person),
 * but not captions labels, which name the speaker of each line.
 */
function applyHandoffs(
  guesses: WordGuess[],
  intervals: readonly SpeakerInterval[],
  hints: HandoffHints,
  options: AttributionOptions,
): void {
  const first = hints.handoffs[0];
  const handoffAt = (guess: WordGuess) => {
    const mid = (guess.word.start + guess.word.end) / 2;
    return hints.handoffs.find((h) => mid >= h.start && mid < h.end);
  };
  // If the highlight mostly disagrees with who was called on, it is wrong
  // before the first call too.
  let checked = 0;
  let agreed = 0;
  for (const guess of guesses) {
    const h = handoffAt(guess);
    if (!h || guess.speaker === null || coveredByCaptions(guess.word, intervals, options)) continue;
    checked++;
    if (guess.speaker === h.speaker) agreed++;
  }
  const highlightWrong = checked > 0 && agreed / checked < 0.5;

  for (const guess of guesses) {
    if (coveredByCaptions(guess.word, intervals, options)) continue;
    const handoff = handoffAt(guess);
    const mid = (guess.word.start + guess.word.end) / 2;
    if (handoff) {
      guess.speaker = handoff.speaker;
      guess.confidence = handoff.guessed ? 0.5 : 0.9;
    } else if (!first || mid < first.start) {
      if (highlightWrong) {
        guess.speaker = hints.opening;
        guess.confidence = hints.opening === null ? 0 : 0.5;
      } else if (
        hints.opening !== null &&
        (guess.speaker === null || guess.confidence < options.uncertainBelow)
      ) {
        // A likely guess, left for you to confirm.
        guess.speaker = hints.opening;
        guess.confidence = 0.5;
      }
    }
  }
}

/** Attributes the tab recording's words to Meet participants. */
export function attributeTabWords(
  words: readonly TimedWord[],
  intervals: readonly SpeakerInterval[],
  options: AttributionOptions = DEFAULT_OPTIONS,
  hints?: HandoffHints,
): Turn[] {
  const guesses: WordGuess[] = words.map((word) => ({ word, ...guessSpeaker(word, intervals, options) }));
  if (hints) applyHandoffs(guesses, intervals, hints, options);
  smoothBlips(guesses);

  const turns: Turn[] = [];
  let run: WordGuess[] = [];
  let runSpeaker: string | null = null;
  let mixed = false;

  const flush = () => {
    if (run.length === 0) return;
    turns.push(toTurn(run, runSpeaker ?? UNKNOWN_SPEAKER, 'tab', options, mixed));
    run = [];
    runSpeaker = null;
    mixed = false;
  };

  for (const guess of guesses) {
    const previous = run.at(-1);
    const gap = previous ? guess.word.start - previous.word.end : 0;
    if (gap > options.maxGapMs) flush();

    if (run.length === 0) {
      run.push(guess);
      runSpeaker = guess.speaker;
      continue;
    }
    if (guess.speaker === null || guess.speaker === runSpeaker) {
      run.push(guess);
    } else if (runSpeaker === null) {
      // The turn started unattributed: the first named speaker takes it.
      runSpeaker = guess.speaker;
      mixed = true;
      run.push(guess);
    } else {
      flush();
      run.push(guess);
      runSpeaker = guess.speaker;
    }
  }
  flush();
  return turns;
}

/** Your microphone's words are always yours: just group them into turns. */
export function attributeMicWords(
  words: readonly TimedWord[],
  selfName: string,
  options: AttributionOptions = DEFAULT_OPTIONS,
): Turn[] {
  const turns: Turn[] = [];
  let run: WordGuess[] = [];
  for (const word of words) {
    const previous = run.at(-1);
    if (previous && word.start - previous.word.end > options.maxGapMs) {
      turns.push(toTurn(run, selfName, 'mic', options, false));
      run = [];
    }
    run.push({ word, speaker: selfName, confidence: 1 });
  }
  if (run.length > 0) turns.push(toTurn(run, selfName, 'mic', options, false));
  return turns;
}

function normalise(word: string): string {
  return word.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
}

/**
 * Without headphones, your microphone also hears the others through your
 * speakers. A mic turn whose words mostly also appear in the tab recording
 * around the same time is that echo: drop it.
 */
export function removeEcho(
  micTurns: readonly Turn[],
  tabWords: readonly TimedWord[],
  windowMs = 2000,
  threshold = 0.6,
): Turn[] {
  return micTurns.filter((turn) => {
    const words = turn.text.split(/\s+/).map(normalise).filter((w) => w !== '');
    if (words.length === 0) return false;
    const nearby = new Set(
      tabWords
        .filter((w) => w.end >= turn.start - windowMs && w.start <= turn.end + windowMs)
        .map((w) => normalise(w.text)),
    );
    const echoed = words.filter((w) => nearby.has(w)).length;
    return echoed / words.length < threshold;
  });
}

/** Combines both recordings into one transcript, in speaking order. */
export function buildTranscript(input: {
  tabWords: readonly TimedWord[];
  micWords: readonly TimedWord[];
  intervals: readonly SpeakerInterval[];
  selfName: string;
  idPrefix: string;
  options?: AttributionOptions;
  handoffs?: HandoffHints;
}): TranscriptSegment[] {
  const options = input.options ?? DEFAULT_OPTIONS;
  const tab = attributeTabWords(input.tabWords, input.intervals, options, input.handoffs);
  const mic = removeEcho(attributeMicWords(input.micWords, input.selfName, options), input.tabWords);
  return [...tab, ...mic]
    .filter((t) => t.text !== '')
    .sort((a, b) => a.start - b.start)
    .map((t, i) => ({
      id: `${input.idPrefix}-${String(i)}`,
      speaker: t.speaker,
      text: t.text,
      startedAt: t.start,
      ...(t.uncertain ? { uncertain: true } : {}),
    }));
}
