import { useEffect, useRef, useState } from 'react';
import type { CaptureSession } from '@/shared/session';
import { saveSession, updateSession } from '@/shared/storage';
import { cleanName } from '@/shared/names';
import { SELF_LABEL } from '@/shared/sorter';
import { UNKNOWN_SPEAKER } from '@/shared/attribution';
import {
  parseEditableText,
  transcriptToEditableText,
  type TranscriptSegment,
} from '@/shared/transcript';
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
    mode: 'captions',
    activity: [],
    participants: [],
    audio: null,
  };
}

/** Sets who said a turn (and marks it checked). */
async function setSpeaker(sessionId: string, segmentId: string, speaker: string) {
  await updateSession((s) =>
    s.id !== sessionId
      ? s
      : {
          ...s,
          segments: s.segments.map((segment) =>
            segment.id === segmentId ? { id: segment.id, speaker, text: segment.text, startedAt: segment.startedAt } : segment,
          ),
        },
  );
}

function SpeakerPicker({
  session,
  segment,
  userName,
}: {
  session: CaptureSession;
  segment: TranscriptSegment;
  userName: string;
}) {
  const names = [
    ...new Set(
      [segment.speaker, ...session.participants, SELF_LABEL, UNKNOWN_SPEAKER].map(cleanName),
    ),
  ];
  const label = (name: string) => (name === SELF_LABEL && userName !== '' ? `${userName} (you)` : name);
  return (
    <span className="speaker-fix">
      <select
        aria-label="Who said this?"
        value={segment.speaker}
        onChange={(e) => void setSpeaker(session.id, segment.id, e.target.value)}
      >
        {names.map((name) => (
          <option key={name} value={name}>
            {label(name)}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="button--small"
        onClick={() => void setSpeaker(session.id, segment.id, segment.speaker)}
      >
        Looks right
      </button>
    </span>
  );
}

export function TranscriptPanel({
  session,
  userName = '',
}: {
  session: CaptureSession | null;
  userName?: string;
}) {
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
        </>
      ) : session && session.segments.length > 0 ? (
        <ol className="transcript" ref={listRef}>
          {session.segments.map((segment) =>
            segment.uncertain === true ? (
              <li key={segment.id} className="uncertain">
                <SpeakerPicker session={session} segment={segment} userName={userName} />{' '}
                {segment.text}
              </li>
            ) : (
              <li key={segment.id}>
                <span className="speaker">{segment.speaker}</span> {segment.text}
              </li>
            ),
          )}
        </ol>
      ) : (
        <p className="muted">
          {session?.mode === 'audio'
            ? capturing
              ? 'Recording. The transcript appears after you stop and transcribe.'
              : 'Transcribe the recording to see the transcript here.'
            : capturing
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
