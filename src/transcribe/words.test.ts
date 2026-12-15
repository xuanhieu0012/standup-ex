import { describe, expect, it } from 'vitest';
import { chunksToWords } from './words';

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
