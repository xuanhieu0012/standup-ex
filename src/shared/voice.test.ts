import { describe, expect, it } from 'vitest';
import { checkVoices, fft, groupVoices, voiceFeatures, type VoiceTurn } from './voice';

const RATE = 16_000;

/** Deterministic pseudo-random numbers. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

/**
 * A crude "voice": a buzz at `pitch` Hz whose harmonics fade by `tilt` per
 * harmonic, with syllable-like loudness changes and a little noise.
 */
function voice(seconds: number, pitch: number, tilt: number, seed: number): Float32Array {
  const rand = random(seed);
  const samples = new Float32Array(seconds * RATE);
  let syllable = 0;
  let level = 0;
  for (let i = 0; i < samples.length; i += 1) {
    if (i % 3200 === 0) {
      syllable = rand();
      level = 0.05 + 0.25 * rand();
    }
    const f0 = pitch * (1 + 0.05 * Math.sin((2 * Math.PI * i) / RATE + syllable * 6));
    let s = 0;
    for (let h = 1; h * f0 < 7000; h += 1) s += tilt ** h * Math.sin((2 * Math.PI * h * f0 * i) / RATE);
    samples[i] = level * s + 0.002 * (rand() - 0.5);
  }
  return samples;
}

describe('fft', () => {
  it('matches a direct DFT', () => {
    const n = 16;
    const input = Array.from({ length: n }, (_, i) => Math.sin(i) + 0.5 * Math.cos(3 * i));
    const re = Float64Array.from(input);
    const im = new Float64Array(n);
    fft(re, im);
    for (let k = 0; k < n; k += 1) {
      let dr = 0;
      let di = 0;
      input.forEach((x, t) => {
        dr += x * Math.cos((-2 * Math.PI * k * t) / n);
        di += x * Math.sin((-2 * Math.PI * k * t) / n);
      });
      expect(re[k]).toBeCloseTo(dr, 9);
      expect(im[k]).toBeCloseTo(di, 9);
    }
  });
});

describe('voiceFeatures', () => {
  it('describes a voice with 24 numbers', () => {
    const features = voiceFeatures(voice(3, 120, 0.8, 1), RATE);
    expect(features).toHaveLength(24);
    expect(features?.every(Number.isFinite)).toBe(true);
  });

  it('gives up on silence or very short sounds', () => {
    expect(voiceFeatures(new Float32Array(RATE * 3), RATE)).toBeNull();
    expect(voiceFeatures(voice(1, 120, 0.8, 1), RATE)).toBeNull();
  });
});

describe('checkVoices', () => {
  const low = (seed: number) => voice(5, 110, 0.85, seed);
  const bright = (seed: number) => voice(5, 210, 0.55, seed);
  const middle = (seed: number) => voice(5, 160, 0.7, seed);
  const turn = (speaker: string, samples: Float32Array, at: number): VoiceTurn => ({
    speaker,
    start: at * 1000,
    end: (at + 5) * 1000,
    features: voiceFeatures(samples, RATE),
  });

  it('flags a name whose turns are two different voices', () => {
    const turns = [
      turn('Mark', low(1), 0),
      turn('Mark', low(2), 5),
      turn('Mark', low(3), 10),
      turn('Mike', middle(4), 15),
      turn('Mike', middle(5), 20),
      turn('Mark', bright(6), 25),
      turn('Mark', bright(7), 30),
      turn('Mark', bright(8), 35),
    ];
    const flags = checkVoices(turns);
    const groups = new Map<string, number[]>();
    for (const f of flags) groups.set(f.group, [...(groups.get(f.group) ?? []), f.index]);
    // Same amount of speech in each voice: both are flagged, as two groups.
    expect([...groups.values()].map((g) => g.sort()).sort()).toEqual([
      [0, 1, 2],
      [5, 6, 7],
    ]);
    expect(flags.every((f) => f.group.startsWith('Mark#'))).toBe(true);
  });

  it('flags only the smaller voice when one clearly dominates', () => {
    const turns = [
      ...[1, 2, 3, 4, 5].map((seed, i) => turn('Mark', low(seed), i * 5)),
      turn('Mike', middle(6), 25),
      turn('Mike', middle(7), 30),
      turn('Mark', bright(8), 35),
      turn('Mark', bright(9), 40),
    ];
    expect(checkVoices(turns).map((f) => f.index)).toEqual([7, 8]);
  });

  it('leaves consistent names alone', () => {
    const turns = [
      turn('Mark', low(1), 0),
      turn('Mark', low(2), 5),
      turn('Mike', middle(3), 10),
      turn('Mike', middle(4), 15),
      turn('Munkith', bright(5), 20),
      turn('Munkith', bright(6), 25),
    ];
    expect(checkVoices(turns)).toEqual([]);
  });

  it('needs enough speech in each voice', () => {
    const turns = [
      turn('Mark', low(1), 0),
      turn('Mark', low(2), 5),
      turn('Mark', low(3), 10),
      { ...turn('Mark', bright(4), 15), end: 17_000 },
      turn('Mike', middle(5), 20),
    ];
    expect(checkVoices(turns)).toEqual([]);
  });
});

describe('groupVoices', () => {
  const voiceLike = (voice: number, seed: number) =>
    Array.from({ length: 24 }, (_, i) => Math.cos((i + 1) * (voice + 1) * 0.9) + 0.05 * Math.sin(seed * 7 + i * 3));
  const turn = (voice: number | null, seed: number) => ({
    start: seed * 1000,
    end: seed * 1000 + 900,
    features: voice === null ? null : voiceLike(voice, seed),
  });

  it('numbers voices in the order they are first heard', () => {
    const turns = [turn(2, 1), turn(2, 2), turn(0, 3), turn(null, 4), turn(1, 5), turn(0, 6), turn(2, 7)];
    expect(groupVoices(turns)).toEqual([0, 0, 1, null, 2, 1, 0]);
  });

  it('never finds more voices than people in the call', () => {
    const turns = [turn(0, 1), turn(1, 2), turn(2, 3), turn(3, 4)];
    const groups = groupVoices(turns, { minSimilarity: 0.2, maxGroups: 2 });
    expect(new Set(groups).size).toBe(2);
  });

  it('works on real-sounding voices', () => {
    const a1 = voice(4, 110, 0.5, 1);
    const b1 = voice(4, 230, 0.85, 2);
    const a2 = voice(4, 112, 0.5, 3);
    const b2 = voice(4, 225, 0.85, 4);
    const groups = groupVoices(
      [a1, b1, a2, b2].map((samples, i) => ({ start: i, end: i + 1, features: voiceFeatures(samples, RATE) })),
    );
    expect(groups).toEqual([0, 1, 0, 1]);
  });
});
