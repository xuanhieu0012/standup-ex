// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CaptureSession } from '@/shared/session';
import { TranscriptPanel } from './TranscriptPanel';

const updates = vi.hoisted(() => ({ last: null as ((s: CaptureSession) => CaptureSession) | null }));
vi.mock('@/shared/storage', () => ({
  saveSession: vi.fn(),
  updateSession: vi.fn((change: (s: CaptureSession) => CaptureSession) => {
    updates.last = change;
    return Promise.resolve();
  }),
}));

afterEach(() => {
  cleanup();
  updates.last = null;
});

const session: CaptureSession = {
  id: 's',
  tabId: 1,
  meetingCode: 'abc-defg-hij',
  status: 'stopped',
  startedAt: 0,
  stoppedAt: 1,
  captionsDetected: false,
  segments: [
    { id: 'a', speaker: 'Mark', text: 'Pre-assortment work.', startedAt: 0 },
    { id: 'b', speaker: 'Mark', text: 'Open PRs for the sync command.', startedAt: 1000, uncertain: true, voiceGroup: 'Mark#voice1' },
    { id: 'c', speaker: 'Mark', text: 'And the data pipeline.', startedAt: 2000, uncertain: true, voiceGroup: 'Mark#voice1' },
  ],
  mode: 'audio',
  activity: [],
  participants: ['Mark', 'Mike'],
  audio: null,
};

function first<T>(items: T[]): T {
  const [item] = items;
  if (item === undefined) throw new Error('nothing found');
  return item;
}

const speakers = () => updates.last?.(session).segments.map((s) => [s.id, s.speaker, s.uncertain ?? false]);

describe('TranscriptPanel speaker fixes', () => {
  it('offers team members who never showed up in Meet, and fixes every line in that voice', () => {
    render(<TranscriptPanel session={session} teamMembers={['Munkith']} />);
    expect(screen.getAllByText(/voice differs from other “Mark” lines/)).toHaveLength(2);
    const picker = first(screen.getAllByRole<HTMLSelectElement>('combobox', { name: 'Who said this?' }));
    fireEvent.change(picker, { target: { value: 'Munkith' } });
    expect(speakers()).toEqual([
      ['a', 'Mark', false],
      ['b', 'Munkith', false],
      ['c', 'Munkith', false],
    ]);
  });

  it('fixes one line when asked to', () => {
    render(<TranscriptPanel session={session} teamMembers={['Munkith']} />);
    const box = first(screen.getAllByRole<HTMLInputElement>('checkbox'));
    fireEvent.click(box);
    const picker = first(screen.getAllByRole<HTMLSelectElement>('combobox', { name: 'Who said this?' }));
    fireEvent.change(picker, { target: { value: 'Munkith' } });
    expect(speakers()).toEqual([
      ['a', 'Mark', false],
      ['b', 'Munkith', false],
      ['c', 'Mark', true],
    ]);
  });

  it('takes a typed name for someone not on any list', () => {
    render(<TranscriptPanel session={session} />);
    const picker = first(screen.getAllByRole<HTMLSelectElement>('combobox', { name: 'Who said this?' }));
    fireEvent.change(picker, { target: { value: '\u0000someone-else' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Denver' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set' }));
    expect(speakers()?.filter(([, speaker]) => speaker === 'Denver')).toHaveLength(2);
  });
});
