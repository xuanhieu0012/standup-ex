import { parseMeetUrl } from '@/shared/meet';
import type { ActiveMeetTab } from '@/shared/messages';

/** The fields of `chrome.tabs.Tab` this module relies on. */
export interface TabLike {
  id?: number | undefined;
  url?: string | undefined;
}

/**
 * Classifies a tab. Chrome only exposes `url` for tabs the extension has host
 * access to (meet.google.com), so for any other site `url` is undefined and
 * the tab is reported as `no-meet`, which is correct.
 */
export function toActiveMeetTab(tab: TabLike | undefined): ActiveMeetTab {
  if (tab?.id === undefined) return { kind: 'no-meet' };

  const info = parseMeetUrl(tab.url);
  switch (info.kind) {
    case 'not-meet':
      return { kind: 'no-meet' };
    case 'meet-home':
      return { kind: 'meet-home', tabId: tab.id };
    case 'meet-call':
      return { kind: 'meet-call', tabId: tab.id, meetingCode: info.meetingCode };
  }
}

export type QueryActiveTab = (windowId: number) => Promise<TabLike | undefined>;

export async function getActiveMeetTab(
  windowId: number,
  queryActiveTab: QueryActiveTab,
): Promise<ActiveMeetTab> {
  return toActiveMeetTab(await queryActiveTab(windowId));
}
