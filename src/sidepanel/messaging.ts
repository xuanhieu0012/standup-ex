import { browser } from 'wxt/browser';
import { isExtensionEvent, type EventMap, type EventType } from '@/shared/messages';

export { sendRequest } from '@/shared/send-request';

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
