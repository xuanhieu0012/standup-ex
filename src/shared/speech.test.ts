import { describe, expect, it } from 'vitest';
import { findSpeechRegions, planChunks } from './speech';

const RATE = 16_000;

/** Quiet background with loud bursts at [from, to] seconds. */
function recording(seconds: number, bursts: [number, number][]): Float32Array {
  const samples = new Float32Array(seconds * RATE);
  for (let i = 0; i < samples.length; i += 1) samples[i] = 0.0005 * Math.sin(i * 1.7);
  for (const [from, to] of bursts) {
    for (let i = Math.round(from * RATE); i < to * RATE; i += 1) samples[i] = 0.3 * Math.sin(i / 7);
  }
  return samples;
}

const inSeconds = (r: { start: number; end: number }) => [r.start / RATE, r.end / RATE];

describe('findSpeechRegions', () => {
  it('finds the loud stretches, padded, and joins short pauses', () => {
    const samples = recording(20, [[1, 3], [3.2, 4], [10, 12], [15, 15.05]]);
    const regions = findSpeechRegions(samples, RATE).map(inSeconds);
    // 1–4 s (the 0.2 s pause is bridged) and 10–12 s; the 50 ms click is dropped.
    expect(regions).toEqual([
      [0.8, 4.2],
      [9.8, 12.2],
    ]);
  });

  it('finds nothing in silence', () => {
    expect(findSpeechRegions(new Float32Array(RATE * 5), RATE)).toEqual([]);
  });
});

describe('planChunks', () => {
  it('keeps pieces under the limit and breaks at long pauses', () => {
    const samples = recording(60, [[1, 5], [6, 10], [20, 24]]);
    const chunks = planChunks(findSpeechRegions(samples, RATE), samples, RATE).map(inSeconds);
    // 1–10 s together (a 1 s pause), then 20–24 s on its own (a 10 s silence).
    expect(chunks).toEqual([
      [0.8, 10.2],
      [19.8, 24.2],
    ]);
  });

  it('splits long continuous speech at its quietest moment', () => {
    const samples = recording(100, [[0, 65]]);
    // A dip in the voice around 25 s.
    for (let i = 25 * RATE; i < 25.1 * RATE; i += 1) samples[i] = 0.01 * Math.sin(i / 7);
    const chunks = planChunks(findSpeechRegions(samples, RATE), samples, RATE);
    for (const chunk of chunks) expect(chunk.end - chunk.start).toBeLessThanOrEqual(28 * RATE);
    expect(chunks[0]?.end).toBeGreaterThan(25 * RATE);
    expect(chunks[0]?.end).toBeLessThan(25.1 * RATE);
    // Nothing lost between pieces.
    chunks.slice(1).forEach((chunk, i) => {
      expect(chunk.start).toBe(chunks[i]?.end);
    });
    expect(chunks.at(-1)?.end).toBeGreaterThanOrEqual(65 * RATE);
  });
});
