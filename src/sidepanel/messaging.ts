import { browser } from 'wxt/browser';
import {
  createRequest,
  isExtensionEvent,
  isWireResponse,
  type EventMap,
  type EventType,
  type RequestPayload,
  type RequestType,
  type ResponseData,
} from '@/shared/messages';

/** Sends a typed request to the service worker and returns its data. */
export async function sendRequest<T extends RequestType>(
  type: T,
  payload: RequestPayload<T>,
): Promise<ResponseData<T>> {
  const response: unknown = await browser.runtime.sendMessage(
    createRequest(type, payload),
  );
  if (!isWireResponse(response)) {
    throw new Error(`No valid response to "${type}"`);
  }
  if (!response.ok) throw new Error(response.error);
  // Only this extension's service worker answers, with the type's data.
  return response.data as ResponseData<T>;
}

/**
 * Subscribes to one event type from the service worker. Returns a function
 * that unsubscribes.
 */
export function onExtensionEvent<T extends EventType>(
  type: T,
  listener: (payload: EventMap[T]) => void,
): () => void {
  const handle = (message: unknown, sender: { id?: string | undefined }) => {
    if (sender.id !== browser.runtime.id) return;
    if (!isExtensionEvent(type, message)) return;
    listener(message.payload);
  };
  browser.runtime.onMessage.addListener(handle);
  return () => {
    browser.runtime.onMessage.removeListener(handle);
  };
}
