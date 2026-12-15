import { useState } from 'react';
import { notesToMarkdown, type MemberUpdate } from '@/shared/notes';
import type { CaptureSession, Settings } from '@/shared/session';
import { updateSession } from '@/shared/storage';
import { errorMessage } from './format';
import { generateNotes } from './generateNotes';

function ItemList({ label, items }: { label: string; items: readonly string[] }) {
  return (
    <div className="member__section">
      <h4>{label}</h4>
      {items.length === 0 ? (
        <p className="muted">Nothing mentioned</p>
      ) : (
        <ul>
          {items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MemberCard({ member }: { member: MemberUpdate }) {
  return (
    <article className="member">
      <h3>{member.name}</h3>
      <ItemList label="Yesterday" items={member.yesterday} />
      <ItemList label="Today" items={member.today} />
      {member.blockers.length > 0 && (
        <ItemList label="Blockers" items={member.blockers} />
      )}
    </article>
  );
}

export function notesTitle(session: CaptureSession): string {
  return `Standup ${new Date(session.startedAt).toISOString().slice(0, 10)}`;
}

export function NotesPanel({
  session,
  settings,
}: {
  session: CaptureSession | null;
  settings: Settings;
}) {
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const hasTranscript = session?.segments.some((s) => s.text.trim() !== '') ?? false;
  const capturing = session?.status === 'capturing';
  const missingKey = settings.apiKey.trim() === '';

  async function generate() {
    if (!session) return;
    setGenerating(true);
    setError(null);
    try {
      const notes = await generateNotes({
        apiKey: settings.apiKey,
        segments: session.segments,
        startedAt: session.startedAt,
        meetingCode: session.meetingCode,
        userName: settings.userName,
      });
      await updateSession((s) =>
        s.id === session.id ? { ...s, notes, notesGeneratedAt: Date.now() } : s,
      );
    } catch (e: unknown) {
      setError(errorMessage(e));
    } finally {
      setGenerating(false);
    }
  }

  async function copy() {
    if (!session?.notes) return;
    await navigator.clipboard.writeText(notesToMarkdown(session.notes, notesTitle(session)));
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
    }, 2000);
  }

  let hint: string | null = null;
  if (!hasTranscript) hint = 'Capture or paste a transcript first.';
  else if (capturing) hint = 'Stop the capture to generate notes.';
  else if (missingKey) hint = 'Add your Claude API key in Settings below.';

  return (
    <section className="card" aria-labelledby="notes-heading">
      <header className="card__header">
        <h2 id="notes-heading">Standup notes</h2>
        {session?.notes && (
          <button type="button" className="button--small" onClick={() => void copy()}>
            {copied ? 'Copied' : 'Copy Markdown'}
          </button>
        )}
      </header>

      <div className="controls">
        <button
          type="button"
          className="button--primary"
          disabled={generating || hint !== null}
          onClick={() => void generate()}
        >
          {generating
            ? 'Generating…'
            : session?.notes
              ? 'Regenerate notes'
              : 'Generate notes'}
        </button>
      </div>
      {hint && <p className="muted">{hint}</p>}
      {!hint && !session?.notes && !generating && (
        <p className="muted">
          Sends the transcript to the Claude API with your key and returns
          Yesterday / Today / Blockers for each person.
        </p>
      )}

      {error && (
        <p className="callout callout--error" role="alert">
          {error}
        </p>
      )}

      {session?.notes && (
        <div className="notes">
          {session.notes.members.length === 0 && (
            <p className="muted">No standup updates were found in the transcript.</p>
          )}
          {session.notes.members.map((member, i) => (
            <MemberCard key={`${member.name}-${String(i)}`} member={member} />
          ))}
          {session.notes.other_notes.length > 0 && (
            <article className="member">
              <h3>Other notes</h3>
              <ul>
                {session.notes.other_notes.map((note, i) => (
                  <li key={i}>{note}</li>
                ))}
              </ul>
            </article>
          )}
        </div>
      )}
    </section>
  );
}
