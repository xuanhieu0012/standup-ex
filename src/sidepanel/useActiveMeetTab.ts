import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import type { ActiveMeetTab } from '@/shared/messages';
import { onExtensionEvent, sendRequest } from './messaging';

export type ActiveMeetTabState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; activeTab: ActiveMeetTab };

/**
 * The Meet status of the active tab in the window this side panel belongs to.
 * Asks the service worker once, then follows its change events.
 */
export function useActiveMeetTab(): ActiveMeetTabState {
  const [state, setState] = useState<ActiveMeetTabState>({ status: 'loading' });

  useEffect(() => {
    // Mutable flags shared with the async callbacks below.
    const flags = { cancelled: false, receivedEvent: false };
    let windowId: number | undefined;

    // Subscribe first, so a change during the initial request is not missed.
    const unsubscribe = onExtensionEvent('meet/active-tab-changed', (event) => {
      if (windowId !== undefined && event.windowId !== windowId) return;
      flags.receivedEvent = true;
      setState({ status: 'ready', activeTab: event.activeTab });
    });

    void (async () => {
      try {
        const currentWindow = await browser.windows.getCurrent();
        if (currentWindow.id === undefined) throw new Error('No window id');
        windowId = currentWindow.id;
        const activeTab = await sendRequest('meet/get-active-tab', {
          windowId,
        });
        // An event that arrived meanwhile is newer than this answer.
        if (!flags.cancelled && !flags.receivedEvent) {
          setState({ status: 'ready', activeTab });
        }
      } catch (error: unknown) {
        if (!flags.cancelled) {
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
    })();

    return () => {
      flags.cancelled = true;
      unsubscribe();
    };
  }, []);

  return state;
}
