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

/**
 * Captions stored by older versions can repeat one sentence many times
 * (see collapseRepeats); show and use them cleaned up.
 */
export function cleanCaptions(session: CaptureSession | null): CaptureSession | null {
  if (session?.mode !== 'captions') return session;
  return {
    ...session,
    segments: session.segments.map((s) => {
      const text = collapseRepeats(s.text);
      return text === s.text ? s : { ...s, text };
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
      setState({ loaded: true, value: parsed.success ? cleanCaptions(parsed.data) : null });
    });
    void loadSession().then((value) => {
      if (!cancelled) setState((s) => (s.loaded ? s : { loaded: true, value: cleanCaptions(value) }));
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
