import { z } from 'zod';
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
});
export type CaptureSession = z.infer<typeof CaptureSessionSchema>;

export const SettingsSchema = z.object({
  /** Replaces Meet's "You" label for the person running the extension. */
  userName: z.string(),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = { userName: '' };

/** chrome.storage.local keys. */
export const STORAGE_KEYS = {
  session: 'session',
  settings: 'settings',
} as const;
