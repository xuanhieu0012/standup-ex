import type { ActiveMeetTabState } from './useActiveMeetTab';

export function MeetStatus({ state }: { state: ActiveMeetTabState }) {
  switch (state.status) {
    case 'loading':
      return <p className="status">Checking the active tab…</p>;
    case 'error':
      return (
        <p className="status status--error" role="alert">
          Could not check the active tab: {state.message}
        </p>
      );
    case 'ready':
      switch (state.activeTab.kind) {
        case 'meet-call':
          return (
            <p className="status status--ok">
              <span className="dot dot--ok" aria-hidden="true" />
              Google Meet call detected{' '}
              <code>{state.activeTab.meetingCode}</code>
            </p>
          );
        case 'meet-home':
          return (
            <p className="status">
              <span className="dot dot--warn" aria-hidden="true" />
              Google Meet is open, but this tab is not in a call.
            </p>
          );
        case 'no-meet':
          return (
            <p className="status">
              <span className="dot" aria-hidden="true" />
              No Google Meet call in the active tab. Switch to your standup’s
              Meet tab.
            </p>
          );
      }
  }
}
