// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CaptionsRunner, type SendUpdate } from './captions-runner';

const CAPTIONS = (text: string) => `
  <div role="region" aria-label="Captions"><div>
    <div><span class="NWpY1d">Ana</span><div class="bh44bd">${text}</div></div>
  </div></div>`;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '';
});
afterEach(() => {
  vi.useRealTimers();
});

describe('CaptionsRunner', () => {
  it('sends captured segments and stops when told the session ended', async () => {
    const send = vi.fn<SendUpdate>().mockResolvedValue({ active: true });
    const runner = new CaptionsRunner(document, send, () => 1000);

    runner.start('s1');
    await vi.advanceTimersByTimeAsync(0);
    // First (forced) flush: no captions on screen yet.
    expect(send).toHaveBeenLastCalledWith({ sessionId: 's1', captionsDetected: false, segments: [] });

    document.body.innerHTML = CAPTIONS('Yesterday I shipped it');
    await vi.advanceTimersByTimeAsync(1500);
    expect(send).toHaveBeenLastCalledWith({
      sessionId: 's1',
      captionsDetected: true,
      segments: [{ id: 's1-0', speaker: 'Ana', text: 'Yesterday I shipped it', startedAt: 1000 }],
    });

    send.mockResolvedValue({ active: false });
    const text = document.querySelector('.bh44bd');
    if (text) text.textContent = 'Yesterday I shipped it to prod';
    await vi.advanceTimersByTimeAsync(1500);
    expect(runner.activeSessionId).toBeNull();
  });

  it('keeps segments that failed to send for the next flush', async () => {
    const send = vi.fn<SendUpdate>().mockRejectedValueOnce(new Error('offline'));
    send.mockResolvedValue({ active: true });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    document.body.innerHTML = CAPTIONS('Hello team');
    const runner = new CaptionsRunner(document, send, () => 5);

    runner.start('s1');
    await vi.advanceTimersByTimeAsync(0);
    await runner.flush(true);
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({
        segments: [{ id: 's1-0', speaker: 'Ana', text: 'Hello team', startedAt: 5 }],
      }),
    );
    runner.stop();
  });
});
