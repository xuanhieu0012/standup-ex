import { useState } from 'react';
import type { Settings } from '@/shared/session';
import { saveSettings } from '@/shared/storage';
import { errorMessage } from './format';

/**
 * Settings form. The parent remounts it (via `key`) when the stored settings
 * change, so the fields always start from the saved values.
 */
export function SettingsPanel({ settings }: { settings: Settings }) {
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [userName, setUserName] = useState(settings.userName);
  const [status, setStatus] = useState<string | null>(null);

  const dirty = apiKey !== settings.apiKey || userName !== settings.userName;

  async function save() {
    try {
      await saveSettings({ apiKey: apiKey.trim(), userName: userName.trim() });
      setStatus('Saved');
    } catch (e: unknown) {
      setStatus(errorMessage(e));
    }
  }

  return (
    <details className="card settings" open={settings.apiKey === ''}>
      <summary>
        <h2>Settings</h2>
      </summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label htmlFor="api-key">Claude API key</label>
        <input
          id="api-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="sk-ant-…"
          value={apiKey}
          onChange={(e) => {
            setApiKey(e.target.value);
            setStatus(null);
          }}
        />
        <p className="muted">
          Create one at console.anthropic.com. It is stored only in this
          browser and sent only to the Claude API when you generate notes.
        </p>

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
        <p className="muted">Meet labels your own captions “You”; this name replaces it in the notes.</p>

        <div className="controls">
          <button type="submit" className="button--primary" disabled={!dirty}>
            Save settings
          </button>
          {status && <span className="muted" role="status">{status}</span>}
        </div>
      </form>
    </details>
  );
}
