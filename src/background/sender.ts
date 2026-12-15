/** The fields of `chrome.runtime.MessageSender` this module relies on. */
export interface SenderLike {
  id?: string | undefined;
  url?: string | undefined;
}

/**
 * True for messages sent by one of this extension's own pages (the side panel,
 * later the offscreen document), whether or not the page is open in a tab.
 * False for content scripts (their `url` is the web page's), other extensions
 * and web pages.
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
