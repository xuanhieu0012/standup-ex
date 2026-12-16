import { z } from 'zod';

export const TranscriptSegmentSchema = z.object({
  id: z.string(),
  speaker: z.string(),
  text: z.string(),
  /** Epoch ms when the caption first appeared (or the first word was said). */
  startedAt: z.number(),
  /** Audio mode: the speaker name is a guess that should be checked. */
  uncertain: z.boolean().optional(),
  /**
   * Audio mode: lines given the same name but in a different voice from that
   * name's other lines share this id, so they can be renamed together.
   */
  voiceGroup: z.string().optional(),
});
export type TranscriptSegment = z.infer<typeof TranscriptSegmentSchema>;

/**
 * Merges updated segments into a transcript: replaces segments with the same
 * id, appends new ones, and keeps the result in speaking order.
 */
export function upsertSegments(
  existing: readonly TranscriptSegment[],
  updates: readonly TranscriptSegment[],
): TranscriptSegment[] {
  const byId = new Map(existing.map((s) => [s.id, s]));
  for (const update of updates) byId.set(update.id, update);
  return [...byId.values()].sort((a, b) => a.startedAt - b.startedAt);
}

function formatOffset(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** Renders a transcript as "[mm:ss] Speaker: text" lines. */
export function formatTranscript(
  segments: readonly TranscriptSegment[],
  startedAt: number,
): string {
  return segments
    .filter((s) => s.text.trim() !== '')
    .map(
      (s) =>
        `[${formatOffset(s.startedAt - startedAt)}] ${s.speaker}: ${s.text.trim()}`,
    )
    .join('\n');
}

/** Renders a transcript as editable "Speaker: text" lines. */
export function transcriptToEditableText(
  segments: readonly TranscriptSegment[],
): string {
  return segments.map((s) => `${s.speaker}: ${s.text}`).join('\n');
}

const EDITABLE_LINE = /^\s*(?:\[\d{1,3}:\d{2}\]\s*)?([^:\n]{1,80}?)\s*:\s*(.*)$/;

/**
 * Parses "Speaker: text" lines (an optional "[mm:ss]" prefix is ignored).
 * A line without a speaker continues the previous segment. Segment times are
 * spaced one second apart from `startedAt` to keep their order.
 */
export function parseEditableText(
  text: string,
  startedAt: number,
  idPrefix: string,
): TranscriptSegment[] {
  const segments: TranscriptSegment[] = [];
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (line === '') continue;
    const match = EDITABLE_LINE.exec(line);
    const speaker = match?.[1]?.trim();
    const body = match?.[2]?.trim();
    const previous = segments.at(-1);
    if (speaker !== undefined && body !== undefined) {
      segments.push({
        id: `${idPrefix}-${segments.length}`,
        speaker,
        text: body,
        startedAt: startedAt + segments.length * 1000,
      });
    } else if (previous) {
      previous.text = `${previous.text} ${line}`.trim();
    } else {
      segments.push({
        id: `${idPrefix}-0`,
        speaker: 'Unknown',
        text: line,
        startedAt,
      });
    }
  }
  return segments;
}
