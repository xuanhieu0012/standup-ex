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
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({ sessionId: 's1', captionsDetected: false, segments: [] }),
    );

    document.body.innerHTML = CAPTIONS('Yesterday I shipped it');
    await vi.advanceTimersByTimeAsync(1500);
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sessionId: 's1',
        captionsDetected: true,
        segments: [{ id: 's1-0', speaker: 'Ana', text: 'Yesterday I shipped it', startedAt: 1000 }],
        participants: ['Ana'],
      }),
    );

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

  it('records who Meet highlights as speaking, with times', async () => {
    let now = 0;
    const send = vi.fn<SendUpdate>().mockResolvedValue({ active: true });
    const runner = new CaptionsRunner(document, send, () => now);
    document.body.innerHTML = `
      <div data-participant-id="1"><span class="zWGUib">Ben</span><div class="kssMZb"></div></div>
      <div data-participant-id="2"><span class="zWGUib">Sam</span></div>
      <div data-participant-id="3"><span data-self-name="You">You</span><div class="kssMZb"></div></div>`;

    runner.start('s1');
    for (let i = 0; i < 4; i += 1) {
      now += 250;
      await vi.advanceTimersByTimeAsync(250);
    }
    runner.stop();
    await vi.advanceTimersByTimeAsync(0);

    const calls = send.mock.calls.map(([payload]) => payload);
    const activity = calls.flatMap((payload) => payload.activity);
    expect(activity.every((interval) => interval.speaker === 'Ben')).toBe(true);
    expect(Math.max(...activity.map((interval) => interval.end))).toBeGreaterThanOrEqual(1000);
    expect(calls.at(-1)?.participants).toEqual(['Ben', 'Sam']);
  });
});
