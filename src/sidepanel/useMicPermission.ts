import { useEffect, useState } from 'react';

export type MicPermission = 'granted' | 'denied' | 'prompt' | 'unknown';

/** Whether this extension may use the microphone, kept up to date. */
export function useMicPermission(): MicPermission {
  const [state, setState] = useState<MicPermission>('unknown');
  useEffect(() => {
    let status: PermissionStatus | null = null;
    let cancelled = false;
    const update = () => {
      if (status) setState(status.state);
    };
    navigator.permissions
      .query({ name: 'microphone' })
      .then((result) => {
        if (cancelled) return;
        status = result;
        update();
        result.addEventListener('change', update);
      })
      .catch(() => {
        // Not supported here: the recorder reports a mic problem itself.
      });
    return () => {
      cancelled = true;
      status?.removeEventListener('change', update);
    };
  }, []);
  return state;
}
