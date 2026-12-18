import { useEffect, useRef, useState } from 'react';
import type { CaptureSession } from '@/shared/session';
import { saveSession, updateSession } from '@/shared/storage';
import { SELF_LABEL } from '@/shared/sorter';
import { isVoiceLabel, UNKNOWN_SPEAKER } from '@/shared/attribution';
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

/** Sets who said these turns (and marks them checked). */
async function setSpeaker(sessionId: string, segmentIds: readonly string[], speaker: string) {
  const ids = new Set(segmentIds);
  await updateSession((s) =>
    s.id !== sessionId
      ? s
      : {
          ...s,
          segments: s.segments.map((segment) =>
            ids.has(segment.id) ? { id: segment.id, speaker, text: segment.text, startedAt: segment.startedAt } : segment,
          ),
        },
  );
}

const SOMEONE_ELSE = '\u0000someone-else';

function SpeakerPicker({
  session,
  segment,
  userName,
  teamMembers,
}: {
  session: CaptureSession;
  segment: TranscriptSegment;
  userName: string;
  teamMembers: readonly string[];
}) {
  const [typing, setTyping] = useState<string | null>(null);
  const [wholeVoice, setWholeVoice] = useState(true);
  const names = [
    ...new Set([segment.speaker, ...session.participants, ...teamMembers, SELF_LABEL, UNKNOWN_SPEAKER]),
  ];
  const label = (name: string) => (name === SELF_LABEL && userName !== '' ? `${userName} (you)` : name);
  const sameVoice =
    segment.voiceGroup === undefined
      ? []
      : session.segments.filter((s) => s.voiceGroup === segment.voiceGroup && s.uncertain === true);
  const targets = wholeVoice && sameVoice.length > 1 ? sameVoice.map((s) => s.id) : [segment.id];
  const choose = (name: string) => void setSpeaker(session.id, targets, name);

  if (typing !== null) {
    return (
      <span className="speaker-fix">
        <input
          type="text"
          aria-label="Name"
          value={typing}
          autoFocus
          onChange={(e) => {
            setTyping(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && typing.trim() !== '') choose(typing.trim());
            if (e.key === 'Escape') setTyping(null);
          }}
        />
        <button
          type="button"
          className="button--small"
          disabled={typing.trim() === ''}
          onClick={() => {
            choose(typing.trim());
          }}
        >
          Set
        </button>
      </span>
    );
  }

  return (
    <span className="speaker-fix">
      <select
        aria-label="Who said this?"
        value={segment.speaker}
        onChange={(e) => {
          if (e.target.value === SOMEONE_ELSE) setTyping('');
          else choose(e.target.value);
        }}
      >
        {names.map((name) => (
          <option key={name} value={name}>
            {label(name)}
          </option>
        ))}
        <option value={SOMEONE_ELSE}>Someone else…</option>
      </select>
      {!isVoiceLabel(segment.speaker) && (
        <button
          type="button"
          className="button--small"
          onClick={() => {
            choose(segment.speaker);
          }}
        >
          Looks right
        </button>
      )}
      {segment.voiceGroup !== undefined && (
        <span className="muted voice-hint">
          {isVoiceLabel(segment.speaker)
            ? `Meet didn't show who was talking. Lines that sound alike are grouped as “${segment.speaker}”: pick who it is.`
            : `The voice differs from other “${label(segment.speaker)}” lines.`}
          {sameVoice.length > 1 && (
            <label>
              <input
                type="checkbox"
                checked={wholeVoice}
                onChange={(e) => {
                  setWholeVoice(e.target.checked);
                }}
              />{' '}
              Apply to all {String(sameVoice.length)} lines in this voice
            </label>
          )}
        </span>
      )}
    </span>
  );
}

export function TranscriptPanel({
  session,
  userName = '',
  teamMembers = [],
}: {
  session: CaptureSession | null;
  userName?: string;
  teamMembers?: readonly string[];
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
                <SpeakerPicker
                  session={session}
                  segment={segment}
                  userName={userName}
                  teamMembers={teamMembers}
                />{' '}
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
