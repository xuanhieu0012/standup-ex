import { describe, expect, it } from 'vitest';
import { buildTranscript, type TimedWord } from './attribution';
import { findHandoffs, openingSpeaker, soundsLike } from './handoffs';

/** Words from "text" spoken from `at` seconds, 0.3 s each, with times in ms. */
function say(at: number, text: string): TimedWord[] {
  return text.split(' ').map((w, i) => ({
    text: w,
    start: Math.round((at + i * 0.3) * 1000),
    end: Math.round((at + i * 0.3 + 0.3) * 1000),
  }));
}

const people = ['Marta Kowalski', 'Bogdan Petrov', 'Sammantha Reyes', 'Ryan Cole'];

// Modelled on a real standup: the host calls each name, Whisper misspells some.
const meeting: TimedWord[] = [
  ...say(0, 'Yesterday I was working on the export page. I had a discussion with.'),
  ...say(6, 'Nicole.'),
  ...say(8, 'Today I keep going on it.'),
  ...say(12, 'Bogdon.'),
  ...say(15, 'Am I audible?'),
  ...say(18, 'Yesterday I fixed INT 6410. Today vanta issues.'),
  ...say(25, 'Samantha.'),
  ...say(28, 'Yesterday PR roundup. Today e2e tests.'),
  ...say(34, "That's all. Do you mean the other? Never mind. Ryan."),
  ...say(40, 'Yesterday devops planning. Today a meeting.'),
];

describe('soundsLike', () => {
  it('matches names the way speech-to-text misspells them', () => {
    expect(soundsLike('Monket', 'Munkith')).toBe(true);
    expect(soundsLike('Roger', 'Robert')).toBe(true);
    expect(soundsLike('Samantha', 'Sammantha')).toBe(true);
    expect(soundsLike('Mike', 'Mike')).toBe(true);
  });

  it('does not match different names or short words', () => {
    expect(soundsLike('Ryan', 'Robert')).toBe(false);
    expect(soundsLike('Mark', 'Mike')).toBe(false);
    expect(soundsLike('Ana', 'Ann')).toBe(false);
  });
});

describe('findHandoffs', () => {
  it('finds each name called and the turn it starts', () => {
    const { handoffs, callWords } = findHandoffs(meeting, people);
    expect(handoffs.map((h) => h.speaker)).toEqual(['Bogdan Petrov', 'Sammantha Reyes', 'Ryan Cole']);
    expect(handoffs[0]?.end).toBe(handoffs[1]?.start);
    expect(handoffs.at(-1)?.end).toBe(Infinity);
    expect([...callWords].map((i) => meeting[i]?.text)).toEqual(['Bogdon.', 'Samantha.', 'Ryan.']);
  });

  it('ignores a name that finishes the sentence before it', () => {
    const { handoffs } = findHandoffs(meeting, [...people, 'Nicole Hart']);
    expect(handoffs.map((h) => h.speaker)).not.toContain('Nicole Hart');
  });

  it('needs a pause after the name: "Ryan said it was fine" is not a call', () => {
    const words = [...say(0, 'Ryan.'), ...say(0.4, 'said it was fine.')];
    expect(findHandoffs(words, people).handoffs).toEqual([]);
  });

  it('accepts short calls like "Ryan, go ahead."', () => {
    const words = [...say(0, 'Okay. Ryan, go ahead.'), ...say(4, 'Yesterday I shipped it.')];
    expect(findHandoffs(words, people).handoffs.map((h) => h.speaker)).toEqual(['Ryan Cole']);
  });

  it('ends the turn when you are called, without giving it to anyone', () => {
    const words = [...say(0, 'Ryan.'), ...say(2, 'Did stuff.'), ...say(5, 'Hieu.'), ...say(8, 'Hmm.')];
    const { handoffs, callWords } = findHandoffs(words, people, 'Hieu Tran');
    expect(handoffs).toEqual([{ speaker: 'Ryan Cole', start: 300, end: 5300, guessed: false }]);
    expect(callWords.size).toBe(2);
  });

  it('uses the heard name when the participant list is empty', () => {
    const { handoffs } = findHandoffs(meeting, []);
    expect(handoffs.map((h) => [h.speaker, h.guessed])).toContainEqual(['Bogdon', true]);
  });
});

describe('openingSpeaker', () => {
  it('is the one participant nobody called', () => {
    const { handoffs } = findHandoffs(meeting, people);
    expect(openingSpeaker(handoffs, people)).toBe('Marta Kowalski');
    expect(openingSpeaker(handoffs, [...people, 'Extra Person'])).toBeNull();
  });
});

describe('attribution with hand-offs', () => {
  it('names every update even when Meet marked the wrong person throughout', () => {
    const { handoffs, callWords } = findHandoffs(meeting, people);
    const segments = buildTranscript({
      tabWords: meeting.filter((_, i) => !callWords.has(i)),
      micWords: [],
      // The stuck highlight: the same person for the whole call.
      intervals: [{ speaker: 'Ryan Cole', start: 0, end: 60_000, source: 'indicator' }],
      selfName: 'You',
      idPrefix: 't',
      handoffs: { handoffs, opening: openingSpeaker(handoffs, people) },
    });
    const by = (speaker: string) =>
      segments.filter((s) => s.speaker === speaker).map((s) => s.text).join(' ');
    expect(by('Bogdan Petrov')).toContain('INT 6410');
    expect(by('Sammantha Reyes')).toContain('PR roundup');
    expect(by('Ryan Cole')).toBe('Yesterday devops planning. Today a meeting.');
    expect(segments.every((s) => !s.text.includes('Samantha.'))).toBe(true);
  });

  it('keeps captions labels over hand-offs', () => {
    const { handoffs } = findHandoffs(meeting, people);
    const segments = buildTranscript({
      tabWords: say(40, 'Quick question.'),
      micWords: [],
      intervals: [{ speaker: 'Marta Kowalski', start: 39_000, end: 42_000, source: 'captions' }],
      selfName: 'You',
      idPrefix: 't',
      handoffs: { handoffs, opening: null },
    });
    expect(segments.map((s) => s.speaker)).toEqual(['Marta Kowalski']);
  });

  it('pre-fills the opening speaker but asks you to confirm', () => {
    const { handoffs } = findHandoffs(meeting, people);
    const segments = buildTranscript({
      tabWords: say(0, 'Yesterday I was working on the export page.'),
      micWords: [],
      intervals: [],
      selfName: 'You',
      idPrefix: 't',
      handoffs: { handoffs, opening: 'Marta Kowalski' },
    });
    expect(segments).toMatchObject([{ speaker: 'Marta Kowalski', uncertain: true }]);
  });
});
