/**
 * Typed message protocol between extension contexts.
 *
 * - Requests: the side panel or the Meet captions script asks the service
 *   worker for something and awaits a `Response`. Declare a request in
 *   `RequestMap`, give it a payload schema in `requestPayloadSchemas` and a
 *   sender in `requestSources`; the compiler then requires a handler in the
 *   service worker.
 * - Events: the service worker announces a state change to the side panel.
 *   Nobody replies. Declare one in `EventMap`.
 * - Content commands: the service worker tells the captions script in a Meet
 *   tab to start or stop (sent with tabs.sendMessage).
 *
 * Messages arrive as `unknown`; receivers validate them before use.
 */

import { z } from 'zod';
import { SpeakerIntervalSchema, type SpeakerInterval } from './timeline';
import { TranscriptSegmentSchema, type TranscriptSegment } from './transcript';

/** What the service worker knows about the active tab of a browser window. */
export type ActiveMeetTab =
  | { kind: 'no-meet' }
  | { kind: 'meet-home'; tabId: number }
  | { kind: 'meet-call'; tabId: number; meetingCode: string };

const ActiveMeetTabSchema: z.ZodType<ActiveMeetTab> = z.discriminatedUnion(
  'kind',
  [
    z.object({ kind: z.literal('no-meet') }),
    z.object({ kind: z.literal('meet-home'), tabId: z.number() }),
    z.object({
      kind: z.literal('meet-call'),
      tabId: z.number(),
      meetingCode: z.string(),
    }),
  ],
);

// ---------------------------------------------------------------------------
// Requests (to the service worker)
// ---------------------------------------------------------------------------

export interface RequestMap {
  'meet/get-active-tab': {
    payload: { windowId: number };
    response: ActiveMeetTab;
  };
  'capture/start': {
    payload: {
      tabId: number;
      /** "audio" also records the tab (and optionally your mic). */
      mode: CaptureMode;
      includeMic: boolean;
    };
    response: { sessionId: string };
  };
  'capture/stop': {
    payload: Record<string, never>;
    response: { stopped: boolean };
  };
  'captions/update': {
    payload: {
      sessionId: string;
      captionsDetected: boolean;
      segments: TranscriptSegment[];
      /** Who Meet marked as speaking, and when. */
      activity: SpeakerInterval[];
      /** Everyone seen in the call so far (not you). */
      participants: string[];
    };
    /** `active: false` tells the captions script to stop. */
    response: { active: boolean };
  };
  /** The offscreen recorder lost its stream (e.g. the tab closed). */
  'recorder/ended': {
    payload: { recordingId: string; error: string | null };
    response: { ok: true };
  };
}

export type CaptureMode = 'captions' | 'audio';

export type RequestType = keyof RequestMap;
export type RequestPayload<T extends RequestType> = RequestMap[T]['payload'];
export type ResponseData<T extends RequestType> = RequestMap[T]['response'];

export interface Request<T extends RequestType> {
  channel: 'request';
  type: T;
  payload: RequestPayload<T>;
}

/** Any valid request: a union with one member per request type. */
export type AnyRequest = { [K in RequestType]: Request<K> }[RequestType];

export type Response<T extends RequestType> =
  | { ok: true; data: ResponseData<T> }
  | { ok: false; error: string };

/** A response as it arrives over the wire, before the caller types it. */
export type WireResponse =
  | { ok: true; data: unknown }
  | { ok: false; error: string };

/** Which context may send each request. */
export type RequestSource = 'extension-page' | 'meet-tab';

export const requestSources: Record<RequestType, RequestSource> = {
  'meet/get-active-tab': 'extension-page',
  'capture/start': 'extension-page',
  'capture/stop': 'extension-page',
  'captions/update': 'meet-tab',
  'recorder/ended': 'extension-page',
};

const requestPayloadSchemas: {
  [K in RequestType]: z.ZodType<RequestPayload<K>>;
} = {
  'meet/get-active-tab': z.object({ windowId: z.number().int() }),
  'capture/start': z.object({
    tabId: z.number().int(),
    mode: z.enum(['captions', 'audio']),
    includeMic: z.boolean(),
  }),
  'capture/stop': z.object({}).strict(),
  'captions/update': z.object({
    sessionId: z.string(),
    captionsDetected: z.boolean(),
    segments: z.array(TranscriptSegmentSchema).max(500),
    activity: z.array(SpeakerIntervalSchema).max(2000),
    participants: z.array(z.string().max(100)).max(200),
  }),
  'recorder/ended': z.object({ recordingId: z.string(), error: z.string().nullable() }),
};

// ---------------------------------------------------------------------------
// Events (service worker -> side panel)
// ---------------------------------------------------------------------------

export interface EventMap {
  'meet/active-tab-changed': { windowId: number; activeTab: ActiveMeetTab };
}

export type EventType = keyof EventMap;

export interface ExtensionEvent<T extends EventType> {
  channel: 'event';
  type: T;
  payload: EventMap[T];
}

const eventPayloadSchemas: { [K in EventType]: z.ZodType<EventMap[K]> } = {
  'meet/active-tab-changed': z.object({
    windowId: z.number().int(),
    activeTab: ActiveMeetTabSchema,
  }),
};

// ---------------------------------------------------------------------------
// Content commands (service worker -> captions script)
// ---------------------------------------------------------------------------

export interface ContentCommand {
  channel: 'content-command';
  type: 'start' | 'stop';
  sessionId: string;
}

const ContentCommandSchema = z.object({
  channel: z.literal('content-command'),
  type: z.enum(['start', 'stop']),
  sessionId: z.string(),
});

// ---------------------------------------------------------------------------
// Offscreen commands (service worker -> offscreen recorder)
// ---------------------------------------------------------------------------

export type OffscreenCommand =
  | {
      channel: 'offscreen-command';
      type: 'recorder/start';
      recordingId: string;
      /** From chrome.tabCapture.getMediaStreamId, for the Meet tab. */
      streamId: string;
      includeMic: boolean;
    }
  | { channel: 'offscreen-command'; type: 'recorder/stop'; recordingId: string };

export type OffscreenReply =
  | { ok: true; startedAt: number; micIncluded: boolean; micError: string | null }
  | { ok: true; stoppedAt: number }
  | { ok: false; error: string };

const OffscreenCommandSchema = z.discriminatedUnion('type', [
  z.object({
    channel: z.literal('offscreen-command'),
    type: z.literal('recorder/start'),
    recordingId: z.string(),
    streamId: z.string(),
    includeMic: z.boolean(),
  }),
  z.object({
    channel: z.literal('offscreen-command'),
    type: z.literal('recorder/stop'),
    recordingId: z.string(),
  }),
]);

export function isOffscreenCommand(message: unknown): message is OffscreenCommand {
  return OffscreenCommandSchema.safeParse(message).success;
}

// ---------------------------------------------------------------------------
// Constructors and guards
// ---------------------------------------------------------------------------

export function createRequest<T extends RequestType>(
  type: T,
  payload: RequestPayload<T>,
): Request<T> {
  return { channel: 'request', type, payload };
}

export function createEvent<T extends EventType>(
  type: T,
  payload: EventMap[T],
): ExtensionEvent<T> {
  return { channel: 'event', type, payload };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function hasKey<T extends object>(obj: T, key: unknown): key is keyof T {
  return typeof key === 'string' && Object.hasOwn(obj, key);
}

export function isRequest(message: unknown): message is AnyRequest {
  return (
    isRecord(message) &&
    message.channel === 'request' &&
    hasKey(requestPayloadSchemas, message.type) &&
    requestPayloadSchemas[message.type].safeParse(message.payload).success
  );
}

/** True if `message` is a well-formed event of the given type. */
export function isExtensionEvent<T extends EventType>(
  type: T,
  message: unknown,
): message is ExtensionEvent<T> {
  const schema: z.ZodType<EventMap[T]> = eventPayloadSchemas[type];
  return (
    isRecord(message) &&
    message.channel === 'event' &&
    message.type === type &&
    schema.safeParse(message.payload).success
  );
}

export function isContentCommand(message: unknown): message is ContentCommand {
  return ContentCommandSchema.safeParse(message).success;
}

/**
 * Checks the envelope of a response. The data inside is trusted, since only
 * this extension's own service worker answers requests.
 */
export function isWireResponse(message: unknown): message is WireResponse {
  if (!isRecord(message)) return false;
  if (message.ok === true) return 'data' in message;
  return message.ok === false && typeof message.error === 'string';
}
