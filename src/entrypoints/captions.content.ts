import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { CaptionsRunner } from '@/content/captions-runner';
import { isContentCommand } from '@/shared/messages';
import { sendRequest } from '@/shared/send-request';

declare global {
  interface Window {
    __standupAiCaptions?: true;
  }
}

/**
 * Captions script. Not declared in the manifest: the service worker injects
 * it into a Meet tab only when the user starts a capture, so nothing runs on
 * Meet otherwise.
 */
export default defineContentScript({
  matches: ['https://meet.google.com/*'],
  registration: 'runtime',
  main() {
    // The service worker may inject the script more than once.
    if (window.__standupAiCaptions) return;
    window.__standupAiCaptions = true;

    const runner = new CaptionsRunner(document, (payload) =>
      sendRequest('captions/update', payload),
    );

    browser.runtime.onMessage.addListener((message, sender) => {
      if (sender.id !== browser.runtime.id || sender.tab !== undefined) return;
      if (!isContentCommand(message)) return;
      if (message.type === 'start') runner.start(message.sessionId);
      else if (runner.activeSessionId === message.sessionId) runner.stop();
    });

    window.addEventListener('pagehide', () => {
      runner.stop();
    });
  },
});
