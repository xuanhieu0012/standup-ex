import { useEffect, useState } from 'react';
import {
  CaptureSessionSchema,
  DEFAULT_SETTINGS,
  SettingsSchema,
  STORAGE_KEYS,
  type CaptureSession,
  type Settings,
} from '@/shared/session';
import { loadSession, loadSettings, watchStorageKey } from '@/shared/storage';
import { collapseRepeats } from '@/shared/caption-text';
import { undoubleName } from '@/shared/names';

/**
 * Older versions could store a name twice over ("Mark ToddMark Todd") and,
 * in captions mode, one sentence repeated many times (see collapseRepeats).
 * Show and use such sessions cleaned up.
 */
export function cleanSession(session: CaptureSession | null): CaptureSession | null {
  if (!session) return session;
  const captions = session.mode === 'captions';
  return {
    ...session,
    participants: [...new Set(session.participants.map(undoubleName))],
    activity: session.activity.map((a) => ({ ...a, speaker: undoubleName(a.speaker) })),
    segments: session.segments.map((s) => {
      const speaker = undoubleName(s.speaker);
      const text = captions ? collapseRepeats(s.text) : s.text;
      return text === s.text && speaker === s.speaker ? s : { ...s, speaker, text };
    }),
  };
}

export type Loadable<T> = { loaded: false } | { loaded: true; value: T };

/** The stored capture session, kept up to date as it changes. */
export function useSession(): Loadable<CaptureSession | null> {
  const [state, setState] = useState<Loadable<CaptureSession | null>>({
    loaded: false,
  });
  useEffect(() => {
    let cancelled = false;
    const unwatch = watchStorageKey(STORAGE_KEYS.session, (value) => {
      const parsed = CaptureSessionSchema.safeParse(value);
      setState({ loaded: true, value: parsed.success ? cleanSession(parsed.data) : null });
    });
    void loadSession().then((value) => {
      if (!cancelled) setState((s) => (s.loaded ? s : { loaded: true, value: cleanSession(value) }));
    });
    return () => {
      cancelled = true;
      unwatch();
    };
  }, []);
  return state;
}

/** The stored settings, kept up to date as they change. */
export function useSettings(): Loadable<Settings> {
  const [state, setState] = useState<Loadable<Settings>>({ loaded: false });
  useEffect(() => {
    let cancelled = false;
    const unwatch = watchStorageKey(STORAGE_KEYS.settings, (value) => {
      const parsed = SettingsSchema.safeParse(value);
      setState({ loaded: true, value: parsed.success ? parsed.data : DEFAULT_SETTINGS });
    });
    void loadSettings().then((value) => {
      if (!cancelled) setState((s) => (s.loaded ? s : { loaded: true, value }));
    });
    return () => {
      cancelled = true;
      unwatch();
    };
  }, []);
  return state;
}
