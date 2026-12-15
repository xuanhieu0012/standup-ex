import { z } from 'zod';

/** When one person was marked as speaking in Meet (epoch ms). */
export const SpeakerIntervalSchema = z.object({
  speaker: z.string(),
  start: z.number(),
  end: z.number(),
  /** Captions labels are more precise than the active-speaker highlight. */
  source: z.enum(['indicator', 'captions']),
});
export type SpeakerInterval = z.infer<typeof SpeakerIntervalSchema>;

/**
 * Adds intervals to a timeline, merging an interval with an existing one for
 * the same speaker and source when they overlap or touch (within `joinMs`).
 * Content scripts report ongoing intervals repeatedly, so this is idempotent.
 */
export function mergeIntervals(
  existing: readonly SpeakerInterval[],
  added: readonly SpeakerInterval[],
  joinMs = 300,
): SpeakerInterval[] {
  const all = [...existing, ...added].sort((a, b) => a.start - b.start);
  const merged: SpeakerInterval[] = [];
  const open = new Map<string, SpeakerInterval>();
  for (const interval of all) {
    const key = `${interval.source}\u0000${interval.speaker}`;
    const last = open.get(key);
    if (last && interval.start <= last.end + joinMs) {
      last.end = Math.max(last.end, interval.end);
    } else {
      const copy = { ...interval };
      merged.push(copy);
      open.set(key, copy);
    }
  }
  return merged;
}

/**
 * Turns snapshots of "who is speaking now" into intervals. Feed it a snapshot
 * every sample; `drain` returns intervals that changed since the last drain
 * (ongoing ones included, with their end so far).
 */
export class SpeakingTracker {
  private readonly open = new Map<string, SpeakerInterval>();
  private changed: SpeakerInterval[] = [];

  constructor(private readonly source: SpeakerInterval['source']) {}

  sample(speakers: readonly string[], now: number): void {
    const current = new Set(speakers);
    for (const [speaker, interval] of this.open) {
      if (!current.has(speaker)) {
        interval.end = now;
        this.changed.push({ ...interval });
        this.open.delete(speaker);
      }
    }
    for (const speaker of current) {
      const interval = this.open.get(speaker);
      if (interval) interval.end = now;
      else this.open.set(speaker, { speaker, start: now, end: now, source: this.source });
    }
  }

  drain(): SpeakerInterval[] {
    const result = [...this.changed, ...[...this.open.values()].map((i) => ({ ...i }))];
    this.changed = [];
    return result;
  }
}

/**
 * The speaker-highlight timeline is only trusted if it looks like a meeting:
 * with three or more people, no one person can hold most of the speaking
 * time. If one does, the highlight was read wrong (it stuck on one tile), so
 * its intervals are dropped and names come from captions, or are left for
 * you to pick.
 */
export function trustedActivity(
  intervals: readonly SpeakerInterval[],
  participantCount: number,
  maxShare = 0.6,
): { intervals: SpeakerInterval[]; indicatorIgnored: boolean } {
  const totals = new Map<string, number>();
  let sum = 0;
  for (const interval of intervals) {
    if (interval.source !== 'indicator') continue;
    const length = Math.max(0, interval.end - interval.start);
    totals.set(interval.speaker, (totals.get(interval.speaker) ?? 0) + length);
    sum += length;
  }
  const top = Math.max(0, ...totals.values());
  if (participantCount >= 3 && sum > 0 && top / sum > maxShare) {
    return { intervals: intervals.filter((i) => i.source !== 'indicator'), indicatorIgnored: true };
  }
  return { intervals: [...intervals], indicatorIgnored: false };
}
