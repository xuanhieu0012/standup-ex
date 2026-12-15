import { describe, expect, it, vi } from 'vitest';
import type { CaptureSession } from '@/shared/session';
import { CaptureController, CaptureError, type CaptureDeps } from './capture';

const CALL = 'https://meet.google.com/abc-defg-hij';

function setup(overrides: Partial<CaptureDeps> = {}) {
  let stored: CaptureSession | null = null;
  const deps: CaptureDeps = {
    now: () => 1000,
    newId: () => 'session-1',
    loadSession: () => Promise.resolve(stored),
    saveSession: (s) => {
      stored = s;
      return Promise.resolve();
    },
    getTabUrl: () => Promise.resolve(CALL),
    injectCaptionsScript: vi.fn(() => Promise.resolve()),
    sendContentCommand: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
  return { controller: new CaptureController(deps), deps, stored: () => stored };
}

describe('CaptureController', () => {
  it('starts a session on a Meet call tab', async () => {
    const { controller, deps, stored } = setup();
    await expect(controller.start(7)).resolves.toEqual({ sessionId: 'session-1' });
    expect(deps.injectCaptionsScript).toHaveBeenCalledWith(7);
    expect(deps.sendContentCommand).toHaveBeenCalledWith(7, {
      channel: 'content-command',
      type: 'start',
      sessionId: 'session-1',
    });
    expect(stored()).toMatchObject({ status: 'capturing', tabId: 7, meetingCode: 'abc-defg-hij' });
  });

  it('refuses a tab that is not in a call', async () => {
    const { controller, stored } = setup({
      getTabUrl: () => Promise.resolve('https://meet.google.com/'),
    });
    await expect(controller.start(7)).rejects.toBeInstanceOf(CaptureError);
    expect(stored()).toBeNull();
  });

  it('explains how to recover when the script cannot be injected', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { controller, stored } = setup({
      injectCaptionsScript: () => Promise.reject(new Error('Cannot access')),
    });
    await expect(controller.start(7)).rejects.toThrow(/Reload the Meet tab/);
    expect(stored()).toBeNull();
  });

  it('accepts caption updates only for the active session and tab', async () => {
    const { controller, stored } = setup();
    await controller.start(7);
    const segment = { id: 'a', speaker: 'Ana', text: 'hi', startedAt: 1 };

    await expect(
      controller.captionsUpdate(8, { sessionId: 'session-1', captionsDetected: true, segments: [segment] }),
    ).resolves.toEqual({ active: false });
    await expect(
      controller.captionsUpdate(7, { sessionId: 'old', captionsDetected: true, segments: [segment] }),
    ).resolves.toEqual({ active: false });
    await expect(
      controller.captionsUpdate(7, { sessionId: 'session-1', captionsDetected: true, segments: [segment] }),
    ).resolves.toEqual({ active: true });

    expect(stored()?.segments).toEqual([segment]);
    expect(stored()?.captionsDetected).toBe(true);
  });

  it('stops and tells the tab to stop', async () => {
    const { controller, deps, stored } = setup();
    await controller.start(7);
    await expect(controller.stop()).resolves.toEqual({ stopped: true });
    expect(stored()).toMatchObject({ status: 'stopped', stoppedAt: 1000 });
    expect(deps.sendContentCommand).toHaveBeenLastCalledWith(7, expect.objectContaining({ type: 'stop' }));
    await expect(controller.stop()).resolves.toEqual({ stopped: false });
  });

  it('stops when the tab closes or leaves the meeting, not on same-meeting updates', async () => {
    const { controller, stored } = setup();
    await controller.start(7);
    await controller.tabChanged(7, `${CALL}?authuser=0`);
    expect(stored()?.status).toBe('capturing');
    await controller.tabChanged(9, null);
    expect(stored()?.status).toBe('capturing');
    await controller.tabChanged(7, undefined); // navigated to a non-Meet site
    expect(stored()?.status).toBe('stopped');
  });

  it('re-injects the script after the captured tab reloads', async () => {
    const { controller, deps } = setup();
    await controller.start(7);
    vi.mocked(deps.injectCaptionsScript).mockClear();
    await controller.tabLoaded(7, CALL);
    expect(deps.injectCaptionsScript).toHaveBeenCalledWith(7);
  });

  it('runs operations one at a time', async () => {
    const order: string[] = [];
    let release: () => void = () => undefined;
    const { controller } = setup({
      injectCaptionsScript: () =>
        new Promise<void>((resolve) => {
          order.push('inject');
          release = () => {
            resolve();
          };
        }),
    });
    const starting = controller.start(7);
    const stopping = controller.stop().then(() => order.push('stop'));
    await vi.waitFor(() => {
      expect(order).toEqual(['inject']);
    });
    expect(order).toEqual(['inject']); // stop is still queued behind start
    release();
    await Promise.all([starting, stopping]);
    expect(order).toEqual(['inject', 'stop']);
  });
});
