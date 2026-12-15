// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MeetStatus } from './MeetStatus';

afterEach(cleanup);

describe('MeetStatus', () => {
  it('shows the meeting code of a detected call', () => {
    render(
      <MeetStatus
        state={{
          status: 'ready',
          activeTab: { kind: 'meet-call', tabId: 1, meetingCode: 'abc-defg-hij' },
        }}
      />,
    );
    expect(screen.getByText(/Google Meet call detected/)).toBeTruthy();
    expect(screen.getByText('abc-defg-hij')).toBeTruthy();
  });

  it('asks the user to switch to Meet when no call is active', () => {
    render(
      <MeetStatus state={{ status: 'ready', activeTab: { kind: 'no-meet' } }} />,
    );
    expect(screen.getByText(/No Google Meet call/)).toBeTruthy();
  });

  it('reports errors as an alert', () => {
    render(<MeetStatus state={{ status: 'error', message: 'boom' }} />);
    expect(screen.getByRole('alert').textContent).toContain('boom');
  });
});
