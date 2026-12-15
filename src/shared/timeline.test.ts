import { describe, expect, it } from 'vitest';
import { mergeIntervals, SpeakingTracker } from './timeline';

describe('SpeakingTracker', () => {
  it('turns snapshots into intervals and reports ongoing ones', () => {
    const t = new SpeakingTracker('indicator');
    t.sample(['Ana'], 0);
    t.sample(['Ana'], 200);
    expect(t.drain()).toEqual([{ speaker: 'Ana', start: 0, end: 200, source: 'indicator' }]);
    t.sample(['Ben'], 400);
    t.sample([], 600);
    expect(t.drain()).toEqual([
      { speaker: 'Ana', start: 0, end: 400, source: 'indicator' },
      { speaker: 'Ben', start: 400, end: 600, source: 'indicator' },
    ]);
    expect(t.drain()).toEqual([]);
  });
});

describe('mergeIntervals', () => {
  it('merges repeated reports of the same ongoing interval', () => {
    const a = { speaker: 'Ana', start: 0, end: 200, source: 'indicator' as const };
    const merged = mergeIntervals([a], [{ ...a, end: 900 }]);
    expect(merged).toEqual([{ ...a, end: 900 }]);
  });

  it('joins close intervals of one speaker but keeps speakers and sources apart', () => {
    const merged = mergeIntervals(
      [],
      [
        { speaker: 'Ana', start: 0, end: 100, source: 'indicator' },
        { speaker: 'Ana', start: 250, end: 400, source: 'indicator' },
        { speaker: 'Ana', start: 900, end: 1000, source: 'indicator' },
        { speaker: 'Ben', start: 50, end: 300, source: 'indicator' },
        { speaker: 'Ana', start: 0, end: 400, source: 'captions' },
      ],
    );
    expect(merged.map((i) => `${i.source}:${i.speaker}:${String(i.start)}-${String(i.end)}`)).toEqual([
      'indicator:Ana:0-400',
      'captions:Ana:0-400',
      'indicator:Ben:50-300',
      'indicator:Ana:900-1000',
    ]);
  });
});
