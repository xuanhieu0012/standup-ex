import { useEffect, useState } from 'react';
import type { ActiveMeetTab } from '@/shared/messages';
import type { CaptureSession } from '@/shared/session';
import { errorMessage, formatDuration } from './format';
import { sendRequest } from './messaging';

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [active]);
  return now;
}

export function CapturePanel({
  activeTab,
  session,
}: {
  activeTab: ActiveMeetTab | null;
  session: CaptureSession | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const capturing = session?.status === 'capturing';
  const now = useNow(capturing);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e: unknown) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const callTab = activeTab?.kind === 'meet-call' ? activeTab : null;
  const hasPrevious =
    session !== null && (session.segments.length > 0 || session.notes !== null);

  return (
    <section className="card" aria-labelledby="capture-heading">
      <header className="card__header">
        <h2 id="capture-heading">Capture</h2>
        {capturing && (
          <span className="badge badge--live">
            <span className="dot dot--live" aria-hidden="true" />
            Capturing {formatDuration(now - session.startedAt)}
          </span>
        )}
      </header>

      {capturing ? (
        <>
          {session.captionsDetected === false && (
            <p className="callout callout--warn" role="status">
              Captions are off in Meet. Turn them on with the CC button (or
              press <kbd>c</kbd>) so Standup AI can read them.
            </p>
          )}
          {session.captionsDetected === null && (
            <p className="muted">Connecting to the Meet tab…</p>
          )}
          {session.captionsDetected === true && (
            <p className="muted">
              Reading live captions in meeting <code>{session.meetingCode}</code>.
              {' '}
              {String(session.segments.length)} caption line
              {session.segments.length === 1 ? '' : 's'} so far.
            </p>
          )}
          <div className="controls">
            <button
              type="button"
              className="button--primary"
              disabled={busy}
              onClick={() => void run(() => sendRequest('capture/stop', {}))}
            >
              Stop capture
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="muted">
            Standup AI reads Google Meet’s live captions in the Meet tab. Nothing
            leaves your browser until you click “Generate notes”. Let your team
            know you’re taking notes.
          </p>
          {hasPrevious && callTab && (
            <p className="muted">Starting replaces the current transcript and notes.</p>
          )}
          <div className="controls">
            <button
              type="button"
              className="button--primary"
              disabled={busy || !callTab}
              title={callTab ? undefined : 'Switch to a Google Meet call first'}
              onClick={() => {
                if (!callTab) return;
                void run(() => sendRequest('capture/start', { tabId: callTab.tabId }));
              }}
            >
              Start capture
            </button>
          </div>
        </>
      )}

      {error && (
        <p className="callout callout--error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
