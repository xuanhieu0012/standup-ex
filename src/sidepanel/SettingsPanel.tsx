import { useState } from 'react';
import type { Settings } from '@/shared/session';
import { saveSettings } from '@/shared/storage';
import { parseList } from '@/shared/vocabulary';
import { errorMessage } from './format';

/**
 * Settings form. The parent remounts it (via `key`) when the stored settings
 * change, so the fields always start from the saved values.
 */
export function SettingsPanel({ settings }: { settings: Settings }) {
  const [userName, setUserName] = useState(settings.userName);
  const [team, setTeam] = useState(settings.teamMembers.join('\n'));
  const [terms, setTerms] = useState(settings.vocabulary.join('\n'));
  const [prefixes, setPrefixes] = useState(settings.ticketPrefixes.join(', '));
  const [status, setStatus] = useState<string | null>(null);

  const next: Settings = {
    ...settings,
    userName: userName.trim(),
    teamMembers: parseList(team),
    vocabulary: parseList(terms),
    ticketPrefixes: parseList(prefixes).map((p) => p.toUpperCase()),
  };
  const changed = JSON.stringify(next) !== JSON.stringify(settings);

  async function save() {
    try {
      await saveSettings(next);
      setStatus('Saved');
    } catch (e: unknown) {
      setStatus(errorMessage(e));
    }
  }

  const edit = (set: (value: string) => void) => (value: string) => {
    set(value);
    setStatus(null);
  };

  return (
    <details className="card settings" open={settings.userName === ''}>
      <summary>
        <h2>Settings</h2>
      </summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label htmlFor="user-name">Your name</label>
        <input
          id="user-name"
          type="text"
          placeholder="How your team knows you"
          value={userName}
          onChange={(e) => {
            edit(setUserName)(e.target.value);
          }}
        />
        <p className="muted">
          Meet labels your own captions “You”; this name replaces it in the notes.
        </p>

        <label htmlFor="team-members">Team members</label>
        <textarea
          id="team-members"
          rows={4}
          placeholder={'One per line, as you want them spelled\nMark\nMunkith'}
          value={team}
          onChange={(e) => {
            edit(setTeam)(e.target.value);
          }}
        />
        <p className="muted">
          Offered when you fix a speaker, even if Meet never showed them, and
          taught to the speech model (audio mode).
        </p>

        <label htmlFor="vocabulary">Words to expect</label>
        <textarea
          id="vocabulary"
          rows={4}
          placeholder={'Product names and jargon, one per line\nGantt chart\nMath.js\nPostgres'}
          value={terms}
          onChange={(e) => {
            edit(setTerms)(e.target.value);
          }}
        />

        <label htmlFor="ticket-prefixes">Ticket prefixes</label>
        <input
          id="ticket-prefixes"
          type="text"
          placeholder="For example INT, PROJ"
          value={prefixes}
          onChange={(e) => {
            edit(setPrefixes)(e.target.value);
          }}
        />
        <p className="muted">
          Audio mode primes the speech model with these names and words, and
          turns spoken tickets like “I and T 64 80” into INT-6480. The rewrite
          prompt lists them too.
        </p>

        <div className="controls">
          <button type="submit" className="button--primary" disabled={!changed}>
            Save
          </button>
          {status && <span className="muted" role="status">{status}</span>}
        </div>
      </form>
    </details>
  );
}
