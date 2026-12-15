import { z } from 'zod';
import { StandupNotesSchema } from './notes';
import { TranscriptSegmentSchema } from './transcript';

export const CaptureSessionSchema = z.object({
  id: z.string(),
  tabId: z.number(),
  meetingCode: z.string(),
  status: z.enum(['capturing', 'stopped']),
  startedAt: z.number(),
  stoppedAt: z.number().nullable(),
  /** null until the content script has reported in. */
  captionsDetected: z.boolean().nullable(),
  segments: z.array(TranscriptSegmentSchema),
  notes: StandupNotesSchema.nullable(),
  notesGeneratedAt: z.number().nullable(),
});
export type CaptureSession = z.infer<typeof CaptureSessionSchema>;

export const SettingsSchema = z.object({
  apiKey: z.string(),
  /** Replaces Meet's "You" label for the person running the extension. */
  userName: z.string(),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = { apiKey: '', userName: '' };

/** chrome.storage.local keys. */
export const STORAGE_KEYS = {
  session: 'session',
  settings: 'settings',
} as const;
