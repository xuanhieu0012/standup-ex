import { browser } from 'wxt/browser';
import {
  CaptureSessionSchema,
  DEFAULT_SETTINGS,
  SettingsSchema,
  STORAGE_KEYS,
  type CaptureSession,
  type Settings,
} from './session';

/**
 * Typed access to chrome.storage.local. Stored values are validated on read;
 * anything malformed is treated as absent.
 */

export async function loadSession(): Promise<CaptureSession | null> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.session);
  const parsed = CaptureSessionSchema.safeParse(stored[STORAGE_KEYS.session]);
  return parsed.success ? parsed.data : null;
}

export async function saveSession(session: CaptureSession): Promise<void> {
  await browser.storage.local.set({ [STORAGE_KEYS.session]: session });
}

export async function loadSettings(): Promise<Settings> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.settings);
  const parsed = SettingsSchema.safeParse(stored[STORAGE_KEYS.settings]);
  return parsed.success ? parsed.data : DEFAULT_SETTINGS;
}

export async function saveSettings(settings: Settings): Promise<void> {
  await browser.storage.local.set({ [STORAGE_KEYS.settings]: settings });
}

/** Calls `listener` with the new value whenever `key` changes. */
export function watchStorageKey(
  key: (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS],
  listener: (newValue: unknown) => void,
): () => void {
  const handle = (
    changes: Record<string, { newValue?: unknown }>,
    area: string,
  ) => {
    if (area !== 'local') return;
    const change = changes[key];
    if (change) listener(change.newValue);
  };
  browser.storage.onChanged.addListener(handle);
  return () => {
    browser.storage.onChanged.removeListener(handle);
  };
}

/**
 * Read-modify-write of the stored session. Only used by the side panel while
 * no capture is running, so it can't race with the service worker.
 */
export async function updateSession(
  update: (session: CaptureSession) => CaptureSession,
): Promise<void> {
  const session = await loadSession();
  if (session) await saveSession(update(session));
}
