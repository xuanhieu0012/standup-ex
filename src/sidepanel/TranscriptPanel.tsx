import { useEffect, useRef, useState } from 'react';
import type { CaptureSession } from '@/shared/session';
import { saveSession, updateSession } from '@/shared/storage';
import { parseEditableText, transcriptToEditableText } from '@/shared/transcript';
import { errorMessage } from './format';

function newManualSession(text: string): CaptureSession {
  const id = crypto.randomUUID();
  const startedAt = Date.now();
  return {
    id,
    tabId: -1,
    meetingCode: 'pasted transcript',
    status: 'stopped',
    startedAt,
    stoppedAt: startedAt,
    captionsDetected: null,
    segments: parseEditableText(text, startedAt, id),
    notes: null,
    notesGeneratedAt: null,
  };
}

export function TranscriptPanel({ session }: { session: CaptureSession | null }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const capturing = session?.status === 'capturing';
  const segmentCount = session?.segments.length ?? 0;

  // Follow new captions while capturing.
  useEffect(() => {
    const list = listRef.current;
    if (capturing && list) list.scrollTop = list.scrollHeight;
  }, [capturing, segmentCount]);

  async function save() {
    if (draft === null) return;
    setError(null);
    try {
      if (session) {
        await updateSession((s) => ({
          ...s,
          segments: parseEditableText(draft, s.startedAt, `${s.id}-edit-${String(Date.now())}`),
          notes: null,
          notesGeneratedAt: null,
        }));
      } else {
        await saveSession(newManualSession(draft));
      }
      setDraft(null);
    } catch (e: unknown) {
      setError(errorMessage(e));
    }
  }

  return (
    <section className="card" aria-labelledby="transcript-heading">
      <header className="card__header">
        <h2 id="transcript-heading">Transcript</h2>
        {!capturing && draft === null && (
          <button
            type="button"
            className="button--small"
            onClick={() => {
              setDraft(session ? transcriptToEditableText(session.segments) : '');
            }}
          >
            {session ? 'Edit' : 'Paste a transcript'}
          </button>
        )}
      </header>

      {draft !== null ? (
        <>
          <label className="muted" htmlFor="transcript-editor">
            One line per turn: <code>Name: what they said</code>
          </label>
          <textarea
            id="transcript-editor"
            value={draft}
            rows={12}
            onChange={(e) => {
              setDraft(e.target.value);
            }}
          />
          <div className="controls">
            <button type="button" className="button--primary" onClick={() => void save()}>
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(null);
              }}
            >
              Cancel
            </button>
          </div>
          {session?.notes && (
            <p className="muted">Saving clears the notes generated from the old transcript.</p>
          )}
        </>
      ) : session && session.segments.length > 0 ? (
        <ol className="transcript" ref={listRef}>
          {session.segments.map((segment) => (
            <li key={segment.id}>
              <span className="speaker">{segment.speaker}</span> {segment.text}
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">
          {capturing
            ? 'Waiting for someone to speak…'
            : 'Captured captions will appear here.'}
        </p>
      )}

      {error && (
        <p className="callout callout--error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
