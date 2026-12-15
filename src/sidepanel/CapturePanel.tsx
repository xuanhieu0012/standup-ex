import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import type { ActiveMeetTab, CaptureMode } from '@/shared/messages';
import type { CaptureSession } from '@/shared/session';
import { errorMessage, formatDuration } from './format';
import { sendRequest } from './messaging';
import { useMicPermission } from './useMicPermission';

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
  // Off by default: audio mode records only when chosen for this capture.
  const [mode, setMode] = useState<CaptureMode>('captions');
  const [includeMic, setIncludeMic] = useState(true);
  const mic = useMicPermission();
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
    session !== null && (session.segments.length > 0 || session.audio !== null);
  const recording = capturing && session.audio?.status === 'recording';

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
          {recording && (
            <p className="muted">
              Recording the meeting audio
              {session.audio?.micIncluded ? ' and your microphone' : ''}. It is
              transcribed on this device when you stop.
            </p>
          )}
          {session.audio?.error && (
            <p className="callout callout--warn" role="status">
              {session.audio.error}
            </p>
          )}
          {session.captionsDetected === false && session.mode === 'captions' && (
            <p className="callout callout--warn" role="status">
              Captions are off in Meet. Turn them on with the CC button (or
              press <kbd>c</kbd>) so Standup AI can read them.
            </p>
          )}
          {session.captionsDetected === false && session.mode === 'audio' && (
            <p className="callout callout--warn" role="status">
              Turn on captions in Meet (CC button or <kbd>c</kbd>): Standup AI
              uses the caption labels to tell who is speaking. Without them,
              names are a guess.
            </p>
          )}
          {session.captionsDetected === null && (
            <p className="muted">Connecting to the Meet tab…</p>
          )}
          {session.captionsDetected === true && session.mode === 'captions' && (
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
              {recording ? 'Stop recording' : 'Stop capture'}
            </button>
          </div>
        </>
      ) : (
        <>
          <fieldset className="mode">
            <legend className="muted">Transcript from</legend>
            <label>
              <input
                type="radio"
                name="mode"
                checked={mode === 'captions'}
                onChange={() => {
                  setMode('captions');
                }}
              />{' '}
              Meet captions <span className="muted">(live, needs captions on)</span>
            </label>
            <label>
              <input
                type="radio"
                name="mode"
                checked={mode === 'audio'}
                onChange={() => {
                  setMode('audio');
                }}
              />{' '}
              Audio recording <span className="muted">(transcribed on this device after Stop)</span>
            </label>
          </fieldset>
          {mode === 'captions' ? (
            <p className="muted">
              Standup AI reads Google Meet’s live captions in the Meet tab and
              sorts them into notes as people speak. Everything stays in your
              browser.
            </p>
          ) : (
            <>
              <p className="muted">
                Records the Meet tab’s audio, then runs Whisper on this device
                to transcribe it. Turn on Meet’s captions too: they tell
                Standup AI who is speaking. You can fix any name it isn’t sure
                about. Chrome shows
                that the tab is being recorded.
              </p>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={includeMic}
                  onChange={(e) => {
                    setIncludeMic(e.target.checked);
                  }}
                />{' '}
                Record my microphone too (your own update)
              </label>
              {includeMic && mic !== 'granted' && (
                <p className="callout callout--warn">
                  {mic === 'denied'
                    ? 'Chrome blocks the microphone for Standup AI.'
                    : 'Standup AI needs your OK to use the microphone.'}{' '}
                  <button
                    type="button"
                    className="button--small"
                    onClick={() => {
                      void browser.tabs.create({ url: browser.runtime.getURL('/microphone.html') });
                    }}
                  >
                    Allow microphone
                  </button>
                </p>
              )}
            </>
          )}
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
                void run(() =>
                  sendRequest('capture/start', {
                    tabId: callTab.tabId,
                    mode,
                    includeMic: mode === 'audio' && includeMic,
                  }),
                );
              }}
            >
              {mode === 'audio' ? 'Start recording' : 'Start capture'}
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
