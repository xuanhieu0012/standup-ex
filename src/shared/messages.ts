/**
 * Typed message protocol between extension contexts.
 *
 * Two kinds of message travel over `browser.runtime.sendMessage`:
 *
 * - Requests: a UI context (side panel) asks the service worker for something
 *   and awaits a `Response`. Add a request by adding an entry to `RequestMap`
 *   and a payload validator to `requestPayloadValidators`; the compiler then
 *   requires a handler in the service worker.
 * - Events: the service worker announces a state change to whichever UI is
 *   listening. Nobody replies. Add one through `EventMap`.
 *
 * Messages arrive as `unknown`, so every receiver checks them with the guards
 * below before trusting their shape.
 */

/** What the service worker knows about the active tab of a browser window. */
export type ActiveMeetTab =
  | { kind: 'no-meet' }
  | { kind: 'meet-home'; tabId: number }
  | { kind: 'meet-call'; tabId: number; meetingCode: string };

// ---------------------------------------------------------------------------
// Requests (side panel -> service worker)
// ---------------------------------------------------------------------------

export interface RequestMap {
  'meet/get-active-tab': {
    payload: { windowId: number };
    response: ActiveMeetTab;
  };
}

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

// ---------------------------------------------------------------------------
// Constructors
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

// ---------------------------------------------------------------------------
// Runtime validation
// ---------------------------------------------------------------------------

type Validator<T> = (value: unknown) => value is T;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isWindowId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

function isActiveMeetTab(value: unknown): value is ActiveMeetTab {
  if (!isRecord(value)) return false;
  switch (value.kind) {
    case 'no-meet':
      return true;
    case 'meet-home':
      return typeof value.tabId === 'number';
    case 'meet-call':
      return (
        typeof value.tabId === 'number' &&
        typeof value.meetingCode === 'string'
      );
    default:
      return false;
  }
}

const requestPayloadValidators: {
  [K in RequestType]: Validator<RequestPayload<K>>;
} = {
  'meet/get-active-tab': (p): p is RequestPayload<'meet/get-active-tab'> =>
    isRecord(p) && isWindowId(p.windowId),
};

const eventPayloadValidators: {
  [K in EventType]: Validator<EventMap[K]>;
} = {
  'meet/active-tab-changed': (p): p is EventMap['meet/active-tab-changed'] =>
    isRecord(p) && isWindowId(p.windowId) && isActiveMeetTab(p.activeTab),
};

function hasKey<T extends object>(obj: T, key: unknown): key is keyof T {
  return typeof key === 'string' && Object.hasOwn(obj, key);
}

export function isRequest(message: unknown): message is AnyRequest {
  return (
    isRecord(message) &&
    message.channel === 'request' &&
    hasKey(requestPayloadValidators, message.type) &&
    requestPayloadValidators[message.type](message.payload)
  );
}

/** True if `message` is a well-formed event of the given type. */
export function isExtensionEvent<T extends EventType>(
  type: T,
  message: unknown,
): message is ExtensionEvent<T> {
  const isPayload: Validator<EventMap[T]> = eventPayloadValidators[type];
  return (
    isRecord(message) &&
    message.channel === 'event' &&
    message.type === type &&
    isPayload(message.payload)
  );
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
