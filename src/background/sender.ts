import { parseMeetUrl } from '@/shared/meet';

/** The fields of `chrome.runtime.MessageSender` this module relies on. */
export interface SenderLike {
  id?: string | undefined;
  url?: string | undefined;
  tab?: { id?: number | undefined } | undefined;
}

/**
 * True for messages sent by one of this extension's own pages (the side
 * panel), whether or not the page is open in a tab. False for content
 * scripts (their `url` is the web page's), other extensions and web pages.
 */
export function isFromOwnExtensionPage(
  sender: SenderLike,
  extensionId: string,
  extensionOrigin: string,
): boolean {
  return (
    sender.id === extensionId &&
    sender.url?.startsWith(extensionOrigin) === true
  );
}

/**
 * The tab id if the message comes from this extension's script running in a
 * Google Meet tab, otherwise undefined.
 */
export function meetTabIdOf(
  sender: SenderLike,
  extensionId: string,
): number | undefined {
  if (sender.id !== extensionId) return undefined;
  const tabId = sender.tab?.id;
  if (tabId === undefined) return undefined;
  return parseMeetUrl(sender.url).kind === 'not-meet' ? undefined : tabId;
}
