import { useMemo, useState } from 'react';
import { buildRewritePrompt, notesToMarkdown, type MemberUpdate } from '@/shared/notes';
import type { CaptureSession, Settings } from '@/shared/session';
import { notesToShortText } from '@/shared/short-notes';
import { sortTranscript } from '@/shared/sorter';
import { formatTranscript } from '@/shared/transcript';
import { CHAT_APPS, openInChat, type ChatApp } from './chat';
import { errorMessage } from './format';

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
      {member.blockers.length > 0 && <ItemList label="Blockers" items={member.blockers} />}
      {member.unsorted.length > 0 && <ItemList label="Unsorted" items={member.unsorted} />}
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
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null);

  const notes = useMemo(
    () => (session ? sortTranscript(session.segments, settings.userName) : null),
    [session, settings.userName],
  );

  if (!session || !notes || notes.members.length === 0) {
    return (
      <section className="card" aria-labelledby="notes-heading">
        <header className="card__header">
          <h2 id="notes-heading">Standup notes</h2>
        </header>
        <p className="muted">
          Notes appear here as people give their updates, sorted into
          Yesterday, Today and Blockers.
        </p>
      </section>
    );
  }

  const title = notesTitle(session);
  const capturing = session.status === 'capturing';

  function prompt(): string {
    if (!session || !notes) return '';
    const named = session.segments.map((s) =>
      s.speaker === 'You' && settings.userName.trim() !== ''
        ? { ...s, speaker: settings.userName.trim() }
        : s,
    );
    return buildRewritePrompt(
      notes,
      title,
      formatTranscript(named, session.startedAt),
      settings.ticketPrefix,
    );
  }

  async function act(action: () => Promise<string>) {
    try {
      setStatus({ text: await action(), error: false });
    } catch (e: unknown) {
      setStatus({ text: `Could not copy: ${errorMessage(e)}`, error: true });
    }
  }

  const openIn = (app: ChatApp) =>
    act(async () => {
      const prefilled = await openInChat(app, prompt());
      const { label } = CHAT_APPS[app];
      return prefilled
        ? `Opened ${label} with your notes. Check the result there.`
        : `The notes are too long to pre-fill, so they're copied: paste them into ${label} (Ctrl+V or ⌘V) and send.`;
    });

  return (
    <section className="card" aria-labelledby="notes-heading">
      <header className="card__header">
        <h2 id="notes-heading">Standup notes</h2>
        {capturing && <span className="muted">Updating live</span>}
      </header>

      <div className="notes">
        {notes.members.map((member, i) => (
          <MemberCard key={`${member.name}-${String(i)}`} member={member} />
        ))}
      </div>

      <div className="controls controls--wrap">
        <button
          type="button"
          className="button--primary"
          onClick={() =>
            void act(async () => {
              await navigator.clipboard.writeText(notesToShortText(notes, settings.ticketPrefix));
              return 'Short notes copied (Name / Yesterday / Today).';
            })
          }
        >
          Copy short notes
        </button>
      </div>

      <h3 className="subheading">Polish the wording</h3>
      <p className="muted">
        Sorted by keywords, in each person’s own words. For tidier short notes,
        open them in an AI chat you already use: the prompt asks for the same
        Name / Yesterday / Today format, with the transcript included.
      </p>
      <div className="controls controls--wrap">
        <button type="button" className="button--primary" onClick={() => void openIn('chatgpt')}>
          Open in ChatGPT
        </button>
        <button type="button" className="button--primary" onClick={() => void openIn('claude')}>
          Open in Claude
        </button>
        <button
          type="button"
          onClick={() =>
            void act(async () => {
              await navigator.clipboard.writeText(prompt());
              return 'Prompt copied. Paste it into any AI chat.';
            })
          }
        >
          Copy prompt
        </button>
        <button
          type="button"
          onClick={() =>
            void act(async () => {
              await navigator.clipboard.writeText(notesToMarkdown(notes, title));
              return 'Notes copied as Markdown.';
            })
          }
        >
          Copy Markdown
        </button>
      </div>
      {status && (
        <p
          className={status.error ? 'callout callout--error' : 'muted'}
          role={status.error ? 'alert' : 'status'}
        >
          {status.text}
        </p>
      )}
    </section>
  );
}
