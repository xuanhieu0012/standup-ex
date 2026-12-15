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
  mode: 'captions',
  activity: [],
  participants: [],
  audio: null,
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
  it('explains what will appear before anyone has spoken', () => {
    render(<NotesPanel session={null} settings={{ userName: '', whisperModel: 'Xenova/whisper-base.en', ticketPrefix: '' }} />);
    expect(screen.getByText(/Notes appear here/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('sorts the transcript into member notes with the user name for "You"', () => {
    render(
      <NotesPanel
        session={session({
          segments: [
            { id: 'a', speaker: 'Ana', text: 'Yesterday I finished the login page.', startedAt: 0 },
            { id: 'b', speaker: 'You', text: 'Today I will deploy billing.', startedAt: 1 },
          ],
        })}
        settings={{ userName: 'Sam', whisperModel: 'Xenova/whisper-base.en', ticketPrefix: '' }}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Ana' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Sam' })).toBeTruthy();
    expect(screen.getByText('Yesterday I finished the login page.')).toBeTruthy();
    for (const name of [/Open in ChatGPT/, /Open in Claude/, /Copy prompt/, /Copy Markdown/]) {
      expect(button(name).disabled).toBe(false);
    }
  });

  it('marks the notes as live while capturing', () => {
    render(
      <NotesPanel
        session={session({
          status: 'capturing',
          segments: [{ id: 'a', speaker: 'Ana', text: 'Today tests.', startedAt: 0 }],
        })}
        settings={{ userName: '', whisperModel: 'Xenova/whisper-base.en', ticketPrefix: '' }}
      />,
    );
    expect(screen.getByText('Updating live')).toBeTruthy();
  });
});
