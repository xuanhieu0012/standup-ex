import { browser } from 'wxt/browser';
import {
  createRequest,
  isWireResponse,
  type RequestPayload,
  type RequestType,
  type ResponseData,
} from './messages';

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
