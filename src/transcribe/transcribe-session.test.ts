import { describe, expect, it, vi } from 'vitest';
import type { AudioStore } from '@/shared/audio-store';
import type { CaptureSession } from '@/shared/session';
import { SAMPLE_RATE } from './decode';
import type { WhisperChunk } from './models';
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

/** `seconds` of near-silence with loud bursts at the given [from, to] seconds. */
function recording(seconds: number, bursts: [number, number][]): Float32Array {
  const samples = new Float32Array(seconds * SAMPLE_RATE);
  for (let i = 0; i < samples.length; i += 1) samples[i] = 0.0005 * Math.sin(i * 1.7);
  for (const [from, to] of bursts) {
    for (let i = from * SAMPLE_RATE; i < to * SAMPLE_RATE; i += 1) samples[i] = 0.3 * Math.sin(i / 7);
  }
  return samples;
}

const word = (text: string, from: number, to: number): WhisperChunk => ({ text: ` ${text}`, timestamp: [from, to] });

function setup(results: WhisperChunk[][]) {
  const store = {
    getTrack: vi.fn((_id: string, track: string) => Promise.resolve(new Blob([track]))),
  } as unknown as AudioStore;
  const decode = (blob: Blob) =>
    blob.text().then((track) => (track === 'tab' ? recording(12, [[0.2, 1.0], [5.2, 6.0]]) : recording(12, [[10, 11]])));
  const pieces: { length: number; prompt: string }[] = [];
  const transcribe = vi.fn((audio: Float32Array, _model: string, _progress: unknown, prompt: string) => {
    pieces.push({ length: audio.length / SAMPLE_RATE, prompt });
    return Promise.resolve(results[pieces.length - 1] ?? []);
  });
  return { deps: { store, decode, transcribe }, pieces };
}

describe('transcribeSession', () => {
  it('transcribes only the stretches with speech, and names everyone', async () => {
    // Whisper's times are seconds into each piece it was given.
    const { deps, pieces } = setup([
      [word('Shipped', 0.2, 0.5), word('login.', 0.5, 0.8)],
      [word('Fixed', 0.2, 0.5), word('tests.', 0.5, 0.8)],
      [word('Reviewing', 0.2, 0.5), word('PRs.', 0.5, 0.8)],
    ]);
    const segments = await transcribeSession(session, 'Xenova/whisper-tiny.en', deps, () => undefined);

    // Three short pieces (two from the meeting, one from the mic), not 12 s twice.
    expect(pieces).toHaveLength(3);
    for (const piece of pieces) expect(piece.length).toBeLessThan(1.5);
    expect(segments.map((s) => [s.speaker, s.text])).toEqual([
      ['Ana', 'Shipped login.'],
      ['Ben', 'Fixed tests.'],
      ['You', 'Reviewing PRs.'],
    ]);
    // Piece offsets are added back: Ben's words are about 5 s into the recording.
    expect(segments[1]?.startedAt).toBeGreaterThan(1000 + 5000);
    expect(segments[1]?.startedAt).toBeLessThan(1000 + 5400);
  });

  it('primes Whisper with the team and terms, and fixes spoken tickets', async () => {
    const { deps, pieces } = setup([[word('I', 0.2, 0.3), word('and', 0.3, 0.4), word('T', 0.4, 0.5), word('64', 0.5, 0.6), word('80.', 0.6, 0.8)]]);
    const segments = await transcribeSession(session, 'Xenova/whisper-tiny.en', deps, () => undefined, {
      userName: 'Hieu',
      teamMembers: ['Munkith'],
      vocabulary: ['Gantt chart'],
      ticketPrefixes: ['INT'],
    });
    expect(pieces[0]?.prompt).toBe('Daily standup. Team: Hieu, Munkith. Terms: INT-1234, Gantt chart.');
    expect(segments[0]?.text).toBe('INT-6480.');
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

  it('tries again without the word list when Whisper repeats itself', async () => {
    const stuck = Array.from({ length: 30 }, (_, i) => word('I.', 0.2 + i * 0.01, 0.21 + i * 0.01));
    const { deps, pieces } = setup([
      stuck,
      [word('Shipped', 0.2, 0.5), word('login.', 0.5, 0.8)],
      [word('Fixed', 0.2, 0.5), word('tests.', 0.5, 0.8)],
      [word('Reviewing', 0.2, 0.5), word('PRs.', 0.5, 0.8)],
    ]);
    const vocabulary = { userName: 'Hieu', teamMembers: [], vocabulary: [], ticketPrefixes: [] };
    const segments = await transcribeSession(session, 'Xenova/whisper-tiny.en', deps, () => undefined, vocabulary);
    expect(pieces.map((p) => p.prompt !== '')).toEqual([true, false, true, true]);
    expect(segments.map((s) => s.text)).toEqual(['Shipped login.', 'Fixed tests.', 'Reviewing PRs.']);
  });
});
