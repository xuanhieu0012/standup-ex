import { describe, expect, it, vi } from 'vitest';
import type { AudioStore } from '@/shared/audio-store';
import type { CaptureSession } from '@/shared/session';
import { transcribeSession } from './transcribe-session';

const session: CaptureSession = {
  id: 's',
  tabId: 1,
  meetingCode: 'abc-defg-hij',
  status: 'stopped',
  startedAt: 0,
  stoppedAt: 20_000,
  captionsDetected: true,
  segments: [],
  mode: 'audio',
  activity: [
    { speaker: 'Ana', start: 1300, end: 3300, source: 'indicator' },
    { speaker: 'Ben', start: 6300, end: 8300, source: 'indicator' },
  ],
  participants: ['Ana', 'Ben'],
  audio: {
    recordingId: 'r',
    status: 'recorded',
    error: null,
    micIncluded: true,
    startedAt: 1000,
    stoppedAt: 20_000,
  },
};

describe('transcribeSession', () => {
  it('transcribes both tracks and names everyone', async () => {
    const store = {
      getTrack: vi.fn((_id: string, track: string) => Promise.resolve(new Blob([track]))),
    } as unknown as AudioStore;
    const loud = new Float32Array([0.5, -0.5]);
    const transcribe = vi.fn((_audio: Float32Array) => {
      const isTab = transcribe.mock.calls.length === 1;
      return Promise.resolve(
        isTab
          ? [
              { text: ' Shipped', timestamp: [0.2, 0.6] as [number, number] },
              { text: ' login.', timestamp: [0.6, 1.0] as [number, number] },
              { text: ' Fixed', timestamp: [5.2, 5.6] as [number, number] },
              { text: ' tests.', timestamp: [5.6, 6.0] as [number, number] },
            ]
          : [{ text: ' Reviewing PRs.', timestamp: [10, 11] as [number, number] }],
      );
    });

    const { segments } = await transcribeSession(
      session,
      'Xenova/whisper-tiny.en',
      { store, decode: () => Promise.resolve(loud), transcribe },
      () => undefined,
    );

    expect(segments.map((s) => [s.speaker, s.text])).toEqual([
      ['Ana', 'Shipped login.'],
      ['Ben', 'Fixed tests.'],
      ['You', 'Reviewing PRs.'],
    ]);
  });

  it('skips silent tracks without running Whisper', async () => {
    const store = { getTrack: () => Promise.resolve(new Blob(['x'])) } as unknown as AudioStore;
    const transcribe = vi.fn(() => Promise.resolve([]));
    await transcribeSession(
      session,
      'Xenova/whisper-tiny.en',
      { store, decode: () => Promise.resolve(new Float32Array(16)), transcribe },
      () => undefined,
    );
    expect(transcribe).not.toHaveBeenCalled();
  });
});
