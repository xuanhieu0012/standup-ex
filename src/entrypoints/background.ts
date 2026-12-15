import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { getActiveMeetTab } from '@/background/active-meet-tab';
import { CaptureController, CaptureError } from '@/background/capture';
import { startRecorder, stopRecorder } from '@/background/offscreen';
import { createRequestHandler } from '@/background/request-handler';
import { isFromOwnExtensionPage, meetTabIdOf } from '@/background/sender';
import { createEvent, isRequest, requestSources } from '@/shared/messages';
import { loadSession, saveSession } from '@/shared/storage';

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
  // Clicking the toolbar icon opens the side panel. This is done by hand in
  // action.onClicked (not openPanelOnActionClick) because Chrome only counts
  // a click handled there as "invoking" the extension on the tab, which
  // chrome.tabCapture requires before audio mode can record that tab.
  browser.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: false })
    .catch((error: unknown) => {
      console.error('[Standup AI] Could not set side panel behaviour', error);
    });
  browser.action.onClicked.addListener((tab) => {
    // Must run straight away: Chrome only opens the panel during the click.
    browser.sidePanel.open({ windowId: tab.windowId }).catch((error: unknown) => {
      console.error('[Standup AI] Could not open the side panel', error);
    });
  });

  const capture = new CaptureController({
    now: () => Date.now(),
    newId: () => crypto.randomUUID(),
    loadSession,
    saveSession,
    getTabUrl: async (tabId) => (await browser.tabs.get(tabId)).url,
    injectCaptionsScript: async (tabId) => {
      await browser.scripting.executeScript({
        target: { tabId },
        files: ['/content-scripts/captions.js'],
      });
    },
    sendContentCommand: async (tabId, command) => {
      await browser.tabs.sendMessage(tabId, command);
    },
    startRecorder,
    stopRecorder,
  });

  const handleRequest = createRequestHandler(
    {
      'meet/get-active-tab': ({ windowId }) =>
        getActiveMeetTab(windowId, queryActiveTab),
      'capture/start': ({ tabId, mode, includeMic }) =>
        capture.start(tabId, { mode, includeMic }),
      'capture/stop': () => capture.stop(),
      'captions/update': (payload, { meetTabId }) => {
        if (meetTabId === undefined) throw new Error('Not from a Meet tab');
        return capture.captionsUpdate(meetTabId, payload);
      },
      'recorder/ended': (payload) => capture.recorderEnded(payload),
    },
    (error) => {
      if (error instanceof CaptureError) return error.message;
      console.error('[Standup AI] Request failed', error);
      return 'Something went wrong. Check the extension’s service worker console.';
    },
  );

  const extensionOrigin = browser.runtime.getURL('/');

  // MV3: listeners must be registered synchronously, at the top level of the
  // service worker, so Chrome can wake it for them.
  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!isRequest(message)) return false;

    const meetTabId = meetTabIdOf(sender, browser.runtime.id);
    const allowed =
      requestSources[message.type] === 'meet-tab'
        ? meetTabId !== undefined
        : isFromOwnExtensionPage(sender, browser.runtime.id, extensionOrigin);
    if (!allowed) return false;

    void handleRequest(message, { meetTabId }).then(sendResponse);
    return true; // Keeps the channel open for the async response.
  });

  browser.tabs.onActivated.addListener(({ windowId }) => {
    void publishActiveMeetTab(windowId);
  });

  browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.url !== undefined || changeInfo.status === 'loading') {
      // `url` is only reported for meet.google.com pages.
      void capture.tabChanged(tabId, tab.url);
    }
    if (changeInfo.status === 'complete') {
      void capture.tabLoaded(tabId, tab.url);
    }

    // `status` catches navigations to sites whose URL the extension can't see.
    if (!tab.active) return;
    if (changeInfo.url === undefined && changeInfo.status === undefined) return;
    void publishActiveMeetTab(tab.windowId);
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    void capture.tabChanged(tabId, null);
  });
});
