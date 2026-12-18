import { describe, expect, it } from 'vitest';
import {
  attributeMicWords,
  attributeTabWords,
  buildTranscript,
  dropStuckIndicators,
  guessSpeaker,
  stuckIndicators,
  removeEcho,
  UNKNOWN_SPEAKER,
  type TimedWord,
} from './attribution';
import type { SpeakerInterval } from './timeline';

/** Words spoken back to back from `start`, `ms` each. */
function say(text: string, start: number, ms = 300): TimedWord[] {
  return text.split(' ').map((w, i) => ({ text: w, start: start + i * ms, end: start + (i + 1) * ms }));
}

const ind = (speaker: string, start: number, end: number): SpeakerInterval => ({ speaker, start, end, source: 'indicator' });
const cap = (speaker: string, start: number, end: number): SpeakerInterval => ({ speaker, start, end, source: 'captions' });

describe('guessSpeaker', () => {
  it('compensates for the indicator lagging the audio', () => {
    // Ana speaks 1000-1300; Meet highlights her 300 ms late.
    const word = { text: 'hi', start: 1000, end: 1300 };
    expect(guessSpeaker(word, [ind('Ana', 1300, 1600)])).toEqual({ speaker: 'Ana', confidence: 1 });
  });

  it('is less confident when two people are highlighted', () => {
    const word = { text: 'hi', start: 1000, end: 1300 };
    const result = guessSpeaker(word, [ind('Ana', 1300, 1600), ind('Ben', 1300, 1600)]);
    expect(result.confidence).toBeLessThanOrEqual(0.5);
  });

  it('prefers captions labels over the indicator', () => {
    const word = { text: 'hi', start: 1000, end: 1300 };
    const result = guessSpeaker(word, [ind('Ben', 1300, 1600), cap('Ana', 1600, 1900)]);
    expect(result.speaker).toBe('Ana');
  });

  it('borrows a nearby marker with low confidence, or gives up', () => {
    const word = { text: 'hi', start: 1000, end: 1300 };
    expect(guessSpeaker(word, [ind('Ana', 2000, 2500)])).toEqual({ speaker: 'Ana', confidence: 0.3 });
    expect(guessSpeaker(word, [ind('Ana', 9000, 9500)])).toEqual({ speaker: null, confidence: 0 });
  });
});

describe('attributeTabWords', () => {
  it('splits clean turn-taking into named turns', () => {
    const words = [...say('Yesterday I fixed search.', 0), ...say('Today billing.', 2000)];
    const turns = attributeTabWords(words, [ind('Ana', 300, 1500), ind('Ben', 2300, 3000)]);
    expect(turns.map((t) => [t.speaker, t.text, t.uncertain])).toEqual([
      ['Ana', 'Yesterday I fixed search.', false],
      ['Ben', 'Today billing.', false],
    ]);
  });

  it('switches speaker with no pause between them', () => {
    const words = [...say('one two three', 0), ...say('four five six', 900)];
    const turns = attributeTabWords(words, [ind('Ana', 300, 1200), ind('Ben', 1200, 2100)]);
    expect(turns.map((t) => [t.speaker, t.text])).toEqual([
      ['Ana', 'one two three'],
      ['Ben', 'four five six'],
    ]);
  });

  it('ignores a short indicator flicker inside a turn', () => {
    const words = say('a b c d e f g', 0, 300);
    // Ben flickers on during "d" only.
    const turns = attributeTabWords(words, [ind('Ana', 300, 1200), ind('Ben', 1200, 1500), ind('Ana', 1500, 2400)]);
    expect(turns).toHaveLength(1);
    expect(turns[0]?.speaker).toBe('Ana');
  });

  it('starts a new turn after a long pause', () => {
    const words = [...say('first part', 0), ...say('second part', 5000)];
    const turns = attributeTabWords(words, [ind('Ana', 300, 1000), ind('Ana', 5300, 6000)]);
    expect(turns.map((t) => t.text)).toEqual(['first part', 'second part']);
  });

  it('flags turns nobody was marked for', () => {
    const turns = attributeTabWords(say('who said this', 0), []);
    expect(turns).toEqual([
      expect.objectContaining({ speaker: UNKNOWN_SPEAKER, text: 'who said this', uncertain: true }),
    ]);
  });

  it('flags crosstalk as uncertain', () => {
    const turns = attributeTabWords(say('both talking here', 0), [ind('Ana', 300, 1200), ind('Ben', 300, 1200)]);
    expect(turns[0]?.uncertain).toBe(true);
  });

  it('gives an unattributed start to the first named speaker, flagged', () => {
    const words = say('so um yesterday I did tests', 0, 300);
    const turns = attributeTabWords(words, [ind('Ana', 1500, 2100)], {
      lagMs: { indicator: 300, captions: 600 },
      maxGapMs: 1500,
      uncertainBelow: 0.6,
      nearestWithinMs: 100,
      minWordMs: 200,
    });
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({ speaker: 'Ana', uncertain: true });
  });

  it('tidies spacing before punctuation', () => {
    const words = [
      { text: ' Hello', start: 0, end: 300 },
      { text: ' ,', start: 300, end: 350 },
      { text: ' team', start: 350, end: 600 },
    ];
    expect(attributeTabWords(words, [ind('Ana', 300, 900)])[0]?.text).toBe('Hello, team');
  });
});

describe('microphone', () => {
  it('attributes mic words to you, split on pauses', () => {
    const turns = attributeMicWords([...say('my update', 0), ...say('one more thing', 5000)], 'Sam');
    expect(turns.map((t) => [t.speaker, t.text, t.uncertain])).toEqual([
      ['Sam', 'my update', false],
      ['Sam', 'one more thing', false],
    ]);
  });

  it('drops mic turns that are echo of the others', () => {
    const tab = say('today I am on billing', 0);
    const mic = attributeMicWords([...say('today I am on billing', 50), ...say('thanks Ben', 6000)], 'Sam');
    expect(removeEcho(mic, tab).map((t) => t.text)).toEqual(['thanks Ben']);
  });
});

describe('buildTranscript', () => {
  it('merges both recordings in speaking order with uncertain flags', () => {
    const segments = buildTranscript({
      tabWords: [...say('Yesterday reviews.', 0), ...say('who is this', 8000)],
      micWords: say('Today I deploy.', 3000),
      intervals: [ind('Ana', 300, 1000)],
      selfName: 'Sam',
      idPrefix: 's',
    });
    expect(segments).toEqual([
      { id: 's-0', speaker: 'Ana', text: 'Yesterday reviews.', startedAt: 0 },
      { id: 's-1', speaker: 'Sam', text: 'Today I deploy.', startedAt: 3000 },
      { id: 's-2', speaker: UNKNOWN_SPEAKER, text: 'who is this', startedAt: 8000, uncertain: true },
    ]);
  });
});

describe('voice check', () => {
  const words = (n: number, start: number) => say(Array.from({ length: n }, (_, i) => `w${String(i)}`).join(' '), start, 1000);
  /** A made-up voice: a pattern over the features, with a little variation. */
  const voiceLike = (voice: number, seed: number) =>
    Array.from({ length: 24 }, (_, i) => Math.cos((i + 1) * (voice + 1) * 0.9) + 0.05 * Math.sin(seed * 7 + i * 3));

  it('flags the turns of one name that sound like someone else', () => {
    // Ana, Ben, Ana, Ben, Ana: the last "Ana" turn is really another voice.
    const tabWords = [0, 10_000, 20_000, 30_000, 40_000].flatMap((start) => words(10, start));
    const intervals = [
      ind('Ana', 300, 10_300),
      ind('Ben', 10_300, 20_300),
      ind('Ana', 20_300, 30_300),
      ind('Ben', 30_300, 40_300),
      ind('Ana', 40_300, 50_300),
    ];
    const voices: Record<number, number[]> = {
      0: voiceLike(0, 1),
      10_000: voiceLike(1, 2),
      20_000: voiceLike(0, 3),
      30_000: voiceLike(1, 4),
      40_000: voiceLike(2, 5),
    };
    const segments = buildTranscript({
      tabWords,
      micWords: [],
      intervals,
      selfName: 'Sam',
      idPrefix: 's',
      voiceOf: (start) => voices[start] ?? null,
    });
    expect(segments.map((s) => [s.speaker, s.uncertain ?? false, s.voiceGroup])).toEqual([
      ['Ana', false, undefined],
      ['Ben', false, undefined],
      ['Ana', false, undefined],
      ['Ben', false, undefined],
      ['Ana', true, 'Ana#voice1'],
    ]);
  });

  it('changes nothing when every name keeps one voice', () => {
    const tabWords = [0, 10_000, 20_000, 30_000].flatMap((start) => words(10, start));
    const intervals = [
      ind('Ana', 300, 10_300),
      ind('Ben', 10_300, 20_300),
      ind('Ana', 20_300, 30_300),
      ind('Ben', 30_300, 40_300),
    ];
    const segments = buildTranscript({
      tabWords,
      micWords: [],
      intervals,
      selfName: 'Sam',
      idPrefix: 's',
      voiceOf: (start) => voiceLike(start % 20_000 === 0 ? 0 : 1, start),
    });
    expect(segments.some((s) => s.uncertain === true || s.voiceGroup !== undefined)).toBe(false);
  });
});

describe('stuck speaking highlight', () => {
  it('spots highlights that were on for the whole call', () => {
    const intervals = [ind('Ana', 0, 300_000), ind('Ben', 0, 300_000), ind('Cy', 10_000, 20_000)];
    expect(stuckIndicators(intervals)).toEqual(['Ana', 'Ben']);
    expect(dropStuckIndicators(intervals)).toEqual([ind('Cy', 10_000, 20_000)]);
  });

  it('leaves a normal call, a short one and a one-to-one call alone', () => {
    expect(stuckIndicators([ind('Ana', 0, 60_000), ind('Ben', 60_000, 120_000)])).toEqual([]);
    expect(stuckIndicators([ind('Ana', 0, 30_000), ind('Ben', 0, 30_000)])).toEqual([]);
    expect(stuckIndicators([ind('Ana', 0, 300_000)])).toEqual([]);
  });

  it('keeps captions labels even when the highlight is stuck', () => {
    const intervals = [ind('Ana', 0, 300_000), ind('Ben', 0, 300_000), cap('Ana', 0, 300_000)];
    expect(dropStuckIndicators(intervals)).toEqual([cap('Ana', 0, 300_000)]);
  });
});

describe('grouping unnamed lines by voice', () => {
  const words = (n: number, start: number) => say(Array.from({ length: n }, (_, i) => `w${String(i)}`).join(' '), start, 1000);
  const voiceLike = (voice: number, seed: number) =>
    Array.from({ length: 24 }, (_, i) => Math.cos((i + 1) * (voice + 1) * 0.9) + 0.05 * Math.sin(seed * 7 + i * 3));

  it('names turns "Voice 1", "Voice 2"… when the highlight was stuck on everyone', () => {
    const starts = [0, 12_000, 24_000, 36_000, 48_000, 60_000];
    const tabWords = starts.flatMap((start) => words(10, start));
    // The "speaking" element was on every tile for the whole call.
    const intervals = [ind('Ana', 0, 80_000), ind('Ben', 0, 80_000), ind('Cy', 0, 80_000)];
    const voiceAt: Record<number, number> = { 0: 0, 12_000: 0, 24_000: 1, 36_000: 1, 48_000: 2, 60_000: 0 };
    const segments = buildTranscript({
      tabWords,
      micWords: [],
      intervals,
      selfName: 'Sam',
      idPrefix: 's',
      otherPeople: 3,
      voiceOf: (start) => {
        const v = voiceAt[start];
        return v === undefined ? null : voiceLike(v, start);
      },
    });
    expect(segments.map((s) => [s.speaker, s.uncertain, s.voiceGroup])).toEqual([
      ['Voice 1', true, 'Voice 1'],
      ['Voice 1', true, 'Voice 1'],
      ['Voice 2', true, 'Voice 2'],
      ['Voice 2', true, 'Voice 2'],
      ['Voice 3', true, 'Voice 3'],
      ['Voice 1', true, 'Voice 1'],
    ]);
  });

  it('leaves a turn too short to judge as unknown', () => {
    const segments = buildTranscript({
      tabWords: words(5, 0),
      micWords: [],
      intervals: [],
      selfName: 'Sam',
      idPrefix: 's',
      voiceOf: () => null,
    });
    expect(segments.map((s) => s.speaker)).toEqual([UNKNOWN_SPEAKER]);
  });
});
