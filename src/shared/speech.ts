/**
 * Finds where people are talking in a recording, from its loudness, and cuts
 * the recording into pieces for Whisper at the quiet moments.
 *
 * Why: Whisper invents words in silence ("Okay.", "Thank you.") and repeats
 * phrases where its fixed 30-second windows overlap. Giving it only the
 * stretches with speech, cut in pauses, avoids both.
 */

export interface SpeechRegion {
  /** Sample offsets, end exclusive. */
  start: number;
  end: number;
}

export interface SpeechOptions {
  /** Loudness frame length. */
  frameMs: number;
  /** A frame is speech when this many dB above the quiet floor... */
  aboveFloorDb: number;
  /** ...and at least this loud (dBFS). */
  minDb: number;
  /** Pauses shorter than this stay inside one region. */
  bridgeMs: number;
  /** Regions shorter than this (clicks, coughs) are dropped. */
  minRegionMs: number;
  /** Kept around each region so word edges aren't clipped. */
  padMs: number;
}

export const DEFAULT_SPEECH_OPTIONS: SpeechOptions = {
  frameMs: 20,
  aboveFloorDb: 12,
  minDb: -50,
  bridgeMs: 400,
  minRegionMs: 250,
  padMs: 200,
};

function frameDb(samples: Float32Array, from: number, to: number): number {
  let sum = 0;
  for (let i = from; i < to; i += 1) {
    const s = samples[i] ?? 0;
    sum += s * s;
  }
  const rms = Math.sqrt(sum / Math.max(1, to - from));
  return 20 * Math.log10(rms + 1e-9);
}

/** Loudness of each frame, in dBFS. */
export function frameLoudness(
  samples: Float32Array,
  sampleRate: number,
  frameMs = DEFAULT_SPEECH_OPTIONS.frameMs,
): number[] {
  const size = Math.max(1, Math.round((sampleRate * frameMs) / 1000));
  const db: number[] = [];
  for (let start = 0; start < samples.length; start += size) {
    db.push(frameDb(samples, start, Math.min(samples.length, start + size)));
  }
  return db;
}

function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return -Infinity;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[index] ?? -Infinity;
}

/** Stretches of the recording where someone is talking. */
export function findSpeechRegions(
  samples: Float32Array,
  sampleRate: number,
  options: SpeechOptions = DEFAULT_SPEECH_OPTIONS,
): SpeechRegion[] {
  const size = Math.max(1, Math.round((sampleRate * options.frameMs) / 1000));
  const db = frameLoudness(samples, sampleRate, options.frameMs);
  const floor = percentile(db, 0.1);
  const threshold = Math.max(options.minDb, floor + options.aboveFloorDb);

  const toFrames = (ms: number) => Math.max(1, Math.round(ms / options.frameMs));
  const bridge = toFrames(options.bridgeMs);
  const minRegion = toFrames(options.minRegionMs);
  const pad = Math.round((sampleRate * options.padMs) / 1000);

  // Runs of loud frames, joined across short pauses.
  const runs: [number, number][] = [];
  for (let f = 0; f < db.length; f += 1) {
    if ((db[f] ?? -Infinity) < threshold) continue;
    const last = runs.at(-1);
    if (last && f - last[1] <= bridge) last[1] = f + 1;
    else runs.push([f, f + 1]);
  }

  const regions: SpeechRegion[] = [];
  for (const [from, to] of runs) {
    if (to - from < minRegion) continue;
    const start = Math.max(0, from * size - pad);
    const end = Math.min(samples.length, to * size + pad);
    const last = regions.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else regions.push({ start, end });
  }
  return regions;
}

export interface ChunkOptions {
  /** Whisper sees at most 30 s at a time; stay under it. */
  maxChunkMs: number;
  /** A pause longer than this always ends a chunk (no silence inside). */
  maxPauseMs: number;
}

export const DEFAULT_CHUNK_OPTIONS: ChunkOptions = { maxChunkMs: 28_000, maxPauseMs: 2_000 };

/** Splits one long region at its quietest moment in the last part of a chunk. */
function splitLong(
  region: SpeechRegion,
  samples: Float32Array,
  sampleRate: number,
  maxLen: number,
): SpeechRegion[] {
  const pieces: SpeechRegion[] = [];
  const frame = Math.round(sampleRate * 0.02);
  let start = region.start;
  while (region.end - start > maxLen) {
    // Look for the quietest 20 ms in the last third of the allowed length.
    let bestAt = start + maxLen;
    let bestDb = Infinity;
    for (let at = start + Math.floor((maxLen * 2) / 3); at + frame <= start + maxLen; at += frame) {
      const level = frameDb(samples, at, at + frame);
      if (level < bestDb) {
        bestDb = level;
        bestAt = at + Math.floor(frame / 2);
      }
    }
    pieces.push({ start, end: bestAt });
    start = bestAt;
  }
  pieces.push({ start, end: region.end });
  return pieces;
}

/**
 * Groups speech regions into chunks for Whisper: each chunk is at most
 * `maxChunkMs` long, starts and ends in a pause, and holds no long silence.
 */
export function planChunks(
  regions: readonly SpeechRegion[],
  samples: Float32Array,
  sampleRate: number,
  options: ChunkOptions = DEFAULT_CHUNK_OPTIONS,
): SpeechRegion[] {
  const maxLen = Math.floor((sampleRate * options.maxChunkMs) / 1000);
  const maxPause = Math.floor((sampleRate * options.maxPauseMs) / 1000);
  const chunks: SpeechRegion[] = [];
  let current: SpeechRegion | null = null;
  for (const region of regions.flatMap((r) => splitLong(r, samples, sampleRate, maxLen))) {
    if (current && region.start - current.end <= maxPause && region.end - current.start <= maxLen) {
      current.end = region.end;
    } else {
      if (current) chunks.push(current);
      current = { ...region };
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
