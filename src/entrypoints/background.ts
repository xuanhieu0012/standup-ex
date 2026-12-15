import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { getActiveMeetTab } from '@/background/active-meet-tab';
import { createRequestHandler } from '@/background/request-handler';
import { isFromOwnExtensionPage } from '@/background/sender';
import { createEvent, isRequest } from '@/shared/messages';

async function queryActiveTab(windowId: number) {
  const [tab] = await browser.tabs.query({ active: true, windowId });
  return tab;
}

/** Tells any open side panel that a window's active tab may have changed. */
async function publishActiveMeetTab(windowId: number): Promise<void> {
  const activeTab = await getActiveMeetTab(windowId, queryActiveTab);
  try {
    await browser.runtime.sendMessage(
      createEvent('meet/active-tab-changed', { windowId, activeTab }),
    );
  } catch {
    // No side panel is open to receive it. That is normal.
  }
}

export default defineBackground(() => {
  // Clicking the toolbar icon opens the side panel instead of a popup.
  browser.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error: unknown) => {
      console.error('[Standup AI] Could not set side panel behaviour', error);
    });

  const handleRequest = createRequestHandler({
    'meet/get-active-tab': ({ windowId }) =>
      getActiveMeetTab(windowId, queryActiveTab),
  });

  const extensionOrigin = browser.runtime.getURL('/');

  // MV3: listeners must be registered synchronously, at the top level of the
  // service worker, so Chrome can wake it for them.
  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!isFromOwnExtensionPage(sender, browser.runtime.id, extensionOrigin)) {
      return false;
    }
    if (!isRequest(message)) return false;

    void handleRequest(message).then(sendResponse);
    return true; // Keeps the channel open for the async response.
  });

  browser.tabs.onActivated.addListener(({ windowId }) => {
    void publishActiveMeetTab(windowId);
  });

  browser.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
    // `url` is only reported for meet.google.com tabs; `status` catches
    // navigations away from Meet to sites the extension cannot see.
    if (!tab.active) return;
    if (changeInfo.url === undefined && changeInfo.status === undefined) return;
    void publishActiveMeetTab(tab.windowId);
  });
});
