import { describe, expect, it } from 'vitest';
import { explainTabCaptureError } from './tab-capture-errors';

describe('explainTabCaptureError', () => {
  it('says how to call Standup AI on the tab when Chrome wants that', () => {
    const text = explainTabCaptureError(
      'Extension has not been invoked for the current page (see activeTab permission). Chrome pages cannot be captured.',
    );
    expect(text).toContain('Alt+Shift+S');
    expect(text).toContain('toolbar');
  });

  it('explains a tab that something else is already recording', () => {
    expect(explainTabCaptureError('Cannot capture a tab with an active stream.')).toContain('already being recorded');
  });

  it("passes on Chrome's own reason otherwise", () => {
    expect(explainTabCaptureError('Error starting tab capture')).toContain('(Error starting tab capture)');
  });
});
