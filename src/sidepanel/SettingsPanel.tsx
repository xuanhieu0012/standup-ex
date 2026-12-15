import { useState } from 'react';
import type { Settings } from '@/shared/session';
import { saveSettings } from '@/shared/storage';
import { errorMessage } from './format';

/**
 * Settings form. The parent remounts it (via `key`) when the stored settings
 * change, so the field always starts from the saved value.
 */
export function SettingsPanel({ settings }: { settings: Settings }) {
  const [userName, setUserName] = useState(settings.userName);
  const [ticketPrefix, setTicketPrefix] = useState(settings.ticketPrefix);
  const [status, setStatus] = useState<string | null>(null);

  async function save() {
    try {
      await saveSettings({
        ...settings,
        userName: userName.trim(),
        ticketPrefix: ticketPrefix.trim().toUpperCase(),
      });
      setStatus('Saved');
    } catch (e: unknown) {
      setStatus(errorMessage(e));
    }
  }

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
            setUserName(e.target.value);
            setStatus(null);
          }}
        />
        <p className="muted">
          Meet labels your own captions “You”; this name replaces it in the notes.
        </p>
        <label htmlFor="ticket-prefix">Ticket prefix (optional)</label>
        <input
          id="ticket-prefix"
          type="text"
          placeholder="e.g. INT"
          value={ticketPrefix}
          onChange={(e) => {
            setTicketPrefix(e.target.value);
            setStatus(null);
          }}
        />
        <p className="muted">
          In short notes, spoken ticket numbers like “6474” become INT-6474.
        </p>
        <div className="controls">
          <button
            type="submit"
            className="button--primary"
            disabled={userName === settings.userName && ticketPrefix === settings.ticketPrefix}
          >
            Save
          </button>
          {status && <span className="muted" role="status">{status}</span>}
        </div>
      </form>
    </details>
  );
}
