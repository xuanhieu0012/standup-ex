import { describe, expect, it, vi } from 'vitest';

vi.mock('wxt/browser', () => ({ browser: {} }));
const { tabCaptureHelp } = await import('./offscreen');

describe('tabCaptureHelp', () => {
  it('explains each tabCapture refusal', () => {
    expect(tabCaptureHelp('Extension has not been invoked for the current page (see activeTab permission).')).toMatch(
      /click the Standup AI icon/,
    );
    expect(tabCaptureHelp('Cannot capture a tab with an active stream.')).toMatch(/already being recorded/);
    expect(tabCaptureHelp('Something new')).toMatch(/Chrome said: Something new/);
  });
});
