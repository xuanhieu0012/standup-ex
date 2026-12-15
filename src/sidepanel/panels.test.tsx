// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { CaptureSession } from '@/shared/session';
import { CapturePanel } from './CapturePanel';
import { NotesPanel } from './NotesPanel';

afterEach(cleanup);

const session = (overrides: Partial<CaptureSession> = {}): CaptureSession => ({
  id: 's',
  tabId: 1,
  meetingCode: 'abc-defg-hij',
  status: 'stopped',
  startedAt: 0,
  stoppedAt: 1,
  captionsDetected: true,
  segments: [{ id: 'a', speaker: 'Ana', text: 'Done', startedAt: 0 }],
  notes: null,
  notesGeneratedAt: null,
  ...overrides,
});

function button(name: RegExp): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>('button', { name });
}

describe('CapturePanel', () => {
  it('only enables Start in a Meet call', () => {
    const { rerender } = render(<CapturePanel activeTab={{ kind: 'no-meet' }} session={null} />);
    expect(button(/Start capture/).disabled).toBe(true);

    rerender(
      <CapturePanel
        activeTab={{ kind: 'meet-call', tabId: 1, meetingCode: 'abc-defg-hij' }}
        session={null}
      />,
    );
    expect(button(/Start capture/).disabled).toBe(false);
  });

  it('warns when Meet captions are off during a capture', () => {
    render(
      <CapturePanel
        activeTab={null}
        session={session({ status: 'capturing', captionsDetected: false })}
      />,
    );
    expect(screen.getByRole('status').textContent).toMatch(/Captions are off/);
    expect(button(/Stop capture/).disabled).toBe(false);
  });
});

describe('NotesPanel', () => {
  it('asks for an API key before generating', () => {
    render(<NotesPanel session={session()} settings={{ apiKey: '', userName: '' }} />);
    expect(button(/Generate notes/).disabled).toBe(true);
    expect(screen.getByText(/Add your Claude API key/)).toBeTruthy();
  });

  it('does not generate while capturing', () => {
    render(
      <NotesPanel session={session({ status: 'capturing' })} settings={{ apiKey: 'k', userName: '' }} />,
    );
    expect(button(/Generate notes/).disabled).toBe(true);
  });

  it('shows member notes', () => {
    render(
      <NotesPanel
        session={session({
          notes: {
            members: [{ name: 'Ana', yesterday: ['Login page'], today: ['Billing'], blockers: [] }],
            other_notes: [],
          },
        })}
        settings={{ apiKey: 'k', userName: '' }}
      />,
    );
    expect(screen.getByText('Login page')).toBeTruthy();
    expect(button(/Copy Markdown/)).toBeTruthy();
    expect(button(/Regenerate notes/).disabled).toBe(false);
  });
});
