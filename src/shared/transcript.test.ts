import { describe, expect, it } from 'vitest';
import {
  formatTranscript,
  parseEditableText,
  transcriptToEditableText,
  upsertSegments,
} from './transcript';

const seg = (id: string, speaker: string, text: string, startedAt: number) => ({
  id,
  speaker,
  text,
  startedAt,
});

describe('upsertSegments', () => {
  it('replaces by id, appends new ones, keeps speaking order', () => {
    const existing = [seg('a', 'Ana', 'hi', 10), seg('b', 'Ben', 'yo', 20)];
    const result = upsertSegments(existing, [seg('a', 'Ana', 'hi all', 10), seg('c', 'Cy', 'hey', 15)]);
    expect(result.map((s) => [s.id, s.text])).toEqual([
      ['a', 'hi all'],
      ['c', 'hey'],
      ['b', 'yo'],
    ]);
  });
});

describe('formatTranscript', () => {
  it('prefixes offsets from the start and skips empty lines', () => {
    expect(
      formatTranscript([seg('a', 'Ana', ' Done ', 1000), seg('b', 'Ben', '', 2000), seg('c', 'Ben', 'Next', 66_000)], 1000),
    ).toBe('[00:00] Ana: Done\n[01:05] Ben: Next');
  });
});

describe('parseEditableText', () => {
  it('round-trips with transcriptToEditableText', () => {
    const segments = [seg('x', 'Ana', 'Fixed bug 42', 0), seg('y', 'Ben Ng', 'On reviews: all day', 0)];
    const parsed = parseEditableText(transcriptToEditableText(segments), 100, 'p');
    expect(parsed.map((s) => [s.speaker, s.text])).toEqual([
      ['Ana', 'Fixed bug 42'],
      ['Ben Ng', 'On reviews: all day'],
    ]);
    expect(parsed.map((s) => s.startedAt)).toEqual([100, 1100]);
  });

  it('accepts timestamps, joins continuation lines, skips blanks', () => {
    const parsed = parseEditableText('[00:03] Ana: first\ncontinued here\n\nBen: second', 0, 'p');
    expect(parsed.map((s) => [s.speaker, s.text])).toEqual([
      ['Ana', 'first continued here'],
      ['Ben', 'second'],
    ]);
  });

  it('keeps text with no speaker as Unknown', () => {
    expect(parseEditableText('just words', 0, 'p')[0]).toMatchObject({ speaker: 'Unknown', text: 'just words' });
  });
});
