/**
 * A rough voice check: does a turn sound like the other turns given the same
 * name?
 *
 * Meet's speaker highlight sometimes points at the wrong person (or misses
 * someone). When one name's turns fall into two clearly different voices,
 * those turns are flagged so you can pick the right name. Nothing is renamed
 * automatically, and nothing leaves the device.
 *
 * The "voice" of a turn is the average shape of its spectrum (12 cepstral
 * coefficients on a mel scale, their mean and spread). That is far from a
 * real speaker-recognition model, but it separates most voices in a call.
 */

const FRAME = 512;
const HOP = 256;
const BANDS = 24;
const COEFFS = 12;

/** In-place radix-2 FFT. `re` and `im` have a power-of-two length. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j] ?? 0, re[i] ?? 0];
      [im[i], im[j]] = [im[j] ?? 0, im[i] ?? 0];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    const wr = Math.cos(angle);
    const wi = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k += 1) {
        const a = i + k;
        const b = a + len / 2;
        const br = re[b] ?? 0;
        const bi = im[b] ?? 0;
        const tr = br * cr - bi * ci;
        const ti = br * ci + bi * cr;
        re[b] = (re[a] ?? 0) - tr;
        im[b] = (im[a] ?? 0) - ti;
        re[a] = (re[a] ?? 0) + tr;
        im[a] = (im[a] ?? 0) + ti;
        const next = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = next;
      }
    }
  }
}

const melOf = (hz: number) => 2595 * Math.log10(1 + hz / 700);
const hzOf = (mel: number) => 700 * (10 ** (mel / 2595) - 1);

let cached: { sampleRate: number; filters: Float64Array[]; window: Float64Array; dct: Float64Array[] } | null =
  null;

function tables(sampleRate: number) {
  if (cached?.sampleRate === sampleRate) return cached;
  const bins = FRAME / 2 + 1;
  const edges = Array.from({ length: BANDS + 2 }, (_, i) =>
    hzOf(melOf(100) + ((melOf(6000) - melOf(100)) * i) / (BANDS + 1)),
  );
  const filters = Array.from({ length: BANDS }, (_, b) => {
    const lo = edges[b] ?? 0;
    const mid = edges[b + 1] ?? 0;
    const hi = edges[b + 2] ?? 0;
    const f = new Float64Array(bins);
    for (let k = 0; k < bins; k += 1) {
      const hz = (k * sampleRate) / FRAME;
      f[k] = Math.max(0, Math.min((hz - lo) / (mid - lo), (hi - hz) / (hi - mid)));
    }
    return f;
  });
  const window = Float64Array.from({ length: FRAME }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1)));
  const dct = Array.from({ length: COEFFS }, (_, c) =>
    Float64Array.from({ length: BANDS }, (_, b) => Math.cos((Math.PI / BANDS) * (b + 0.5) * (c + 1))),
  );
  cached = { sampleRate, filters, window, dct };
  return cached;
}

/**
 * Voice features of `samples[from, to)`: 24 numbers, or null when there is
 * too little sound to judge (under about 1.5 s of speech).
 */
export function voiceFeatures(
  samples: Float32Array,
  sampleRate: number,
  from = 0,
  to = samples.length,
): number[] | null {
  const { filters, window, dct } = tables(sampleRate);
  const start = Math.max(0, Math.floor(from));
  const end = Math.min(samples.length, Math.floor(to));
  const frames: { energy: number; cepstrum: number[] }[] = [];
  const re = new Float64Array(FRAME);
  const im = new Float64Array(FRAME);
  for (let at = start; at + FRAME <= end; at += HOP) {
    let energy = 0;
    for (let i = 0; i < FRAME; i += 1) {
      const s = samples[at + i] ?? 0;
      energy += s * s;
      re[i] = s * (window[i] ?? 0);
      im[i] = 0;
    }
    fft(re, im);
    const logMel = filters.map((f) => {
      let sum = 0;
      for (let k = 0; k < f.length; k += 1) {
        const w = f[k] ?? 0;
        if (w > 0) sum += w * ((re[k] ?? 0) ** 2 + (im[k] ?? 0) ** 2);
      }
      return Math.log(sum + 1e-10);
    });
    // Remove overall loudness so only the shape of the spectrum counts.
    const mean = logMel.reduce((a, b) => a + b, 0) / BANDS;
    const centred = logMel.map((v) => v - mean);
    frames.push({
      energy,
      cepstrum: dct.map((row) => row.reduce((sum, w, b) => sum + w * (centred[b] ?? 0), 0)),
    });
  }

  // Keep the louder frames (voice), not the pauses between words.
  const energies = frames.map((f) => f.energy).sort((a, b) => a - b);
  const cut = energies[Math.floor(energies.length * 0.4)] ?? 0;
  const voiced = frames.filter((f) => f.energy > cut && f.energy > 1e-6 * FRAME);
  const minFrames = Math.round((1.5 * sampleRate) / HOP);
  if (voiced.length < minFrames * 0.6) return null;

  const means = Array.from({ length: COEFFS }, (_, c) => voiced.reduce((s, f) => s + (f.cepstrum[c] ?? 0), 0) / voiced.length);
  const spreads = means.map((m, c) =>
    Math.sqrt(voiced.reduce((s, f) => s + ((f.cepstrum[c] ?? 0) - m) ** 2, 0) / voiced.length),
  );
  return [...means, ...spreads];
}

export interface VoiceTurn {
  speaker: string;
  start: number;
  end: number;
  /** From voiceFeatures; null when too short to judge. */
  features: number[] | null;
}

export interface VoiceFlag {
  /** Index into the turns passed in. */
  index: number;
  /** Turns that sound alike share a group id. */
  group: string;
}

export interface VoiceCheckOptions {
  /** Each voice must have at least this much speech before it counts. */
  minGroupMs: number;
  /** The two voices must be at least this unlike (mean cosine below). */
  maxBetween: number;
  /** ...and each voice this much more alike within than between. */
  minMargin: number;
}

export const DEFAULT_VOICE_OPTIONS: VoiceCheckOptions = {
  minGroupMs: 8000,
  maxBetween: -0.02,
  minMargin: 0.3,
};

function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}

/** Standardises each feature across the call, so voices are compared with each other. */
function standardise(vectors: readonly number[][]): number[][] {
  const dims = vectors[0]?.length ?? 0;
  const mean = Array.from({ length: dims }, (_, d) => vectors.reduce((s, v) => s + (v[d] ?? 0), 0) / vectors.length);
  const sd = mean.map((m, d) => Math.sqrt(vectors.reduce((s, v) => s + ((v[d] ?? 0) - m) ** 2, 0) / vectors.length) || 1);
  return vectors.map((v) => v.map((x, d) => (x - (mean[d] ?? 0)) / (sd[d] ?? 1)));
}

function meanSimilarity(sim: number[][], a: readonly number[], b: readonly number[], same: boolean): number | null {
  let sum = 0;
  let count = 0;
  for (const i of a) {
    for (const j of b) {
      if (same && j <= i) continue;
      sum += sim[i]?.[j] ?? 0;
      count += 1;
    }
  }
  return count === 0 ? null : sum / count;
}

/**
 * Splits `members` into two voices (2-means on the standardised features,
 * weighted by how long each turn is), starting from the two least alike turns.
 */
function splitInTwo(
  z: readonly number[][],
  sim: readonly (readonly number[])[],
  weight: readonly number[],
  members: readonly number[],
): [number[], number[]] {
  let seeds: [number, number] = [members[0] ?? 0, members[1] ?? 0];
  let lowest = Infinity;
  for (const i of members) {
    for (const j of members) {
      const s = sim[i]?.[j] ?? 0;
      if (i < j && s < lowest) {
        lowest = s;
        seeds = [i, j];
      }
    }
  }
  let centres = seeds.map((i) => z[i] ?? []);
  let groups: [number[], number[]] = [[], []];
  for (let round = 0; round < 20; round += 1) {
    const next: [number[], number[]] = [[], []];
    for (const m of members) {
      const v = z[m] ?? [];
      next[cosine(v, centres[0] ?? []) >= cosine(v, centres[1] ?? []) ? 0 : 1].push(m);
    }
    if (next[0].length === 0 || next[1].length === 0) return groups;
    const same = next.every((g, k) => g.join() === groups[k]?.join());
    groups = next;
    if (same) break;
    centres = groups.map((g) => {
      const total = g.reduce((s, m) => s + (weight[m] ?? 0), 0) || 1;
      return (z[g[0] ?? 0] ?? []).map((_, d) => g.reduce((s, m) => s + (z[m]?.[d] ?? 0) * (weight[m] ?? 0), 0) / total);
    });
  }
  return groups;
}

/**
 * Finds names whose turns fall into two clearly different voices and returns
 * the turns to check. When one voice has much less speech, only its turns are
 * flagged; when both are similar in size, both are (the timeline can't say
 * which voice really is that person).
 */
export function checkVoices(
  turns: readonly VoiceTurn[],
  options: VoiceCheckOptions = DEFAULT_VOICE_OPTIONS,
): VoiceFlag[] {
  const judged = turns
    .map((turn, index) => ({ turn, index }))
    .filter((t): t is { turn: VoiceTurn & { features: number[] }; index: number } => t.turn.features !== null);
  if (judged.length < 4) return [];

  const z = standardise(judged.map((t) => t.turn.features));
  const sim = z.map((a) => z.map((b) => cosine(a, b)));
  const weights = judged.map((t) => t.turn.end - t.turn.start);
  const duration = (members: readonly number[]) => members.reduce((s, m) => s + (weights[m] ?? 0), 0);

  const bySpeaker = new Map<string, number[]>();
  judged.forEach((t, i) => {
    bySpeaker.set(t.turn.speaker, [...(bySpeaker.get(t.turn.speaker) ?? []), i]);
  });

  const flags: VoiceFlag[] = [];
  for (const [speaker, members] of bySpeaker) {
    if (members.length < 2) continue;
    const groups = splitInTwo(z, sim, weights, members);
    const [a, b] = groups;
    if (duration(a) < options.minGroupMs || duration(b) < options.minGroupMs) continue;
    const between = meanSimilarity(sim, a, b, false) ?? 1;
    if (between > options.maxBetween) continue;
    const within = groups
      .map((g) => meanSimilarity(sim, g, g, true))
      .filter((w): w is number => w !== null);
    if (within.length === 0 || Math.min(...within) - between < options.minMargin) continue;

    const [small, large] = duration(a) <= duration(b) ? [a, b] : [b, a];
    const flagged = duration(small) <= duration(large) * 0.6 ? [small] : [small, large];
    flagged.forEach((group, g) => {
      for (const m of group) {
        const index = judged[m]?.index;
        if (index !== undefined) flags.push({ index, group: `${speaker}#voice${String(g + 1)}` });
      }
    });
  }
  return flags.sort((x, y) => x.index - y.index);
}

export interface VoiceGroupOptions {
  /** Two groups are joined while they are at least this alike (mean cosine). */
  minSimilarity: number;
  /** Never more groups than this (the number of other people in the call). */
  maxGroups: number;
}

export const DEFAULT_GROUP_OPTIONS: VoiceGroupOptions = { minSimilarity: 0.2, maxGroups: 8 };

/**
 * Sorts turns nobody could name into voices: turns that sound alike get the
 * same group number (0, 1, … in order of first appearance). Turns too short
 * to judge get null. Average-linkage clustering on the standardised features.
 */
export function groupVoices(
  turns: readonly Pick<VoiceTurn, 'start' | 'end' | 'features'>[],
  options: VoiceGroupOptions = DEFAULT_GROUP_OPTIONS,
): (number | null)[] {
  const judged = turns
    .map((turn, index) => ({ features: turn.features, index }))
    .filter((t): t is { features: number[]; index: number } => t.features !== null);
  const result: (number | null)[] = turns.map(() => null);
  if (judged.length === 0) return result;
  if (judged.length === 1) {
    result[judged[0]?.index ?? 0] = 0;
    return result;
  }

  const z = standardise(judged.map((t) => t.features));
  const sim = z.map((a) => z.map((b) => cosine(a, b)));
  let groups = judged.map((_, i) => [i]);
  const maxGroups = Math.max(1, options.maxGroups);
  while (groups.length > 1) {
    let best = -Infinity;
    let pair: [number, number] = [0, 1];
    for (let a = 0; a < groups.length; a += 1) {
      for (let b = a + 1; b < groups.length; b += 1) {
        const s = meanSimilarity(sim, groups[a] ?? [], groups[b] ?? [], false) ?? -Infinity;
        if (s > best) {
          best = s;
          pair = [a, b];
        }
      }
    }
    if (best < options.minSimilarity && groups.length <= maxGroups) break;
    const [a, b] = pair;
    groups[a] = [...(groups[a] ?? []), ...(groups[b] ?? [])];
    groups = groups.filter((_, k) => k !== b);
  }

  groups
    .sort((x, y) => Math.min(...x) - Math.min(...y))
    .forEach((group, number) => {
      for (const m of group) {
        const index = judged[m]?.index;
        if (index !== undefined) result[index] = number;
      }
    });
  return result;
}
