import { z } from 'zod';
import { SpeakerIntervalSchema } from './timeline';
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
  /** "captions": transcript from Meet's captions. "audio": from the recording. */
  mode: z.enum(['captions', 'audio']).default('captions'),
  /** Who Meet marked as speaking, for naming the speakers in a recording. */
  activity: z.array(SpeakerIntervalSchema).default([]),
  /** Other participants seen in the call, for correcting speaker names. */
  participants: z.array(z.string()).default([]),
  /** Audio mode only. */
  audio: z
    .object({
      recordingId: z.string(),
      status: z.enum(['recording', 'recorded', 'failed']),
      error: z.string().nullable(),
      micIncluded: z.boolean(),
      startedAt: z.number(),
      stoppedAt: z.number().nullable(),
    })
    .nullable()
    .default(null),
});
export type CaptureSession = z.infer<typeof CaptureSessionSchema>;

export const SettingsSchema = z.object({
  /** Replaces Meet's "You" label for the person running the extension. */
  userName: z.string(),
  /** Whisper model for audio mode (see src/transcribe/models.ts). */
  whisperModel: z.string().default('Xenova/whisper-base.en'),
  /** Everyone who may speak, spelled right: offered as names and taught to Whisper. */
  teamMembers: z.array(z.string()).default([]),
  /** Product names and jargon that speech-to-text tends to mishear. */
  vocabulary: z.array(z.string()).default([]),
  /** Ticket prefixes such as "INT": "I and T 64 80" becomes INT-6480. */
  ticketPrefixes: z.array(z.string()).default([]),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  userName: '',
  whisperModel: 'Xenova/whisper-base.en',
  teamMembers: [],
  vocabulary: [],
  ticketPrefixes: [],
};

/** chrome.storage.local keys. */
export const STORAGE_KEYS = {
  session: 'session',
  settings: 'settings',
} as const;
