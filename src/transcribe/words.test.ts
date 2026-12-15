import { describe, expect, it } from 'vitest';
import { chunksToWords, collapseRepeats } from './words';

describe('chunksToWords', () => {
  it('turns seconds into clock times and drops non-speech tokens', () => {
    expect(
      chunksToWords(
        [
          { text: ' Yesterday', timestamp: [0.5, 0.9] },
          { text: ' [BLANK_AUDIO]', timestamp: [0.9, 2] },
          { text: ' I', timestamp: [2, 2.1] },
          { text: ' shipped.', timestamp: [2.1, null] },
        ],
        10_000,
      ),
    ).toEqual([
      { text: 'Yesterday', start: 10_500, end: 10_900 },
      { text: 'I', start: 12_000, end: 12_100 },
      { text: 'shipped.', start: 12_100, end: 12_400 },
    ]);
  });
});

describe('collapseRepeats', () => {
  const words = (text: string) =>
    text.split(' ').map((t, i) => ({ text: t, start: i * 100, end: i * 100 + 90 }));
  const text = (ws: { text: string }[]) => ws.map((w) => w.text).join(' ');

  it("keeps one copy of a phrase Whisper looped on", () => {
    const looped = words("I'll go ahead and I'll go ahead and I'll go ahead and I'll go ahead. Okay.");
    expect(text(collapseRepeats(looped))).toBe("I'll go ahead and Okay.");
  });

  it('leaves ordinary repetition alone', () => {
    const normal = words('Good, good. Version 11 and version 12.');
    expect(text(collapseRepeats(normal))).toBe('Good, good. Version 11 and version 12.');
  });
});
