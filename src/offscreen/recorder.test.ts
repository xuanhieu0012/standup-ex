import { describe, expect, it, vi } from 'vitest';
import type { AudioStore } from '@/shared/audio-store';
import { Recorder } from './recorder';

class FakeTrack extends EventTarget {
  stop = vi.fn();
}

class FakeStream {
  readonly track = new FakeTrack();
  getAudioTracks() {
    return [this.track];
  }
  getTracks() {
    return [this.track];
  }
}

class FakeRecorder extends EventTarget {
  state: 'inactive' | 'recording' = 'inactive';
  start() {
    this.state = 'recording';
    this.emit('a');
  }
  stop() {
    this.emit('b');
    this.state = 'inactive';
    this.dispatchEvent(new Event('stop'));
  }
  private emit(data: string) {
    const event = Object.assign(new Event('dataavailable'), { data: new Blob([data]) });
    this.dispatchEvent(event);
  }
}

function setup(micFails = false) {
  const putChunk = vi.fn(() => Promise.resolve());
  const store = { putChunk, deleteAllExcept: vi.fn(() => Promise.resolve()) } as unknown as AudioStore;
  const streams: FakeStream[] = [];
  const onEnded = vi.fn();
  const connect = vi.fn();
  const recorder = new Recorder({
    store,
    getUserMedia: (constraints) => {
      const isMic = JSON.stringify(constraints).includes('echoCancellation');
      if (isMic && micFails) return Promise.reject(new DOMException('no', 'NotAllowedError'));
      const stream = new FakeStream();
      streams.push(stream);
      return Promise.resolve(stream as unknown as MediaStream);
    },
    createAudioContext: () =>
      ({
        createMediaStreamSource: () => ({ connect }),
        destination: {},
        close: () => Promise.resolve(),
      }) as unknown as AudioContext,
    createMediaRecorder: () => new FakeRecorder() as unknown as MediaRecorder,
    now: () => 42,
    onEnded,
  });
  return { recorder, putChunk, streams, onEnded, connect };
}

describe('Recorder', () => {
  it('records tab and mic separately and saves every chunk on stop', async () => {
    const { recorder, putChunk, streams, connect } = setup();
    await expect(recorder.start('r1', 'stream', true)).resolves.toEqual({
      startedAt: 42,
      micIncluded: true,
      micError: null,
    });
    expect(connect).toHaveBeenCalled(); // tab audio still plays
    await recorder.stop('r1');
    expect(putChunk.mock.calls.map((c: unknown[]) => [c[0], c[1], c[2]])).toEqual([
      ['r1', 'tab', 0],
      ['r1', 'mic', 0],
      ['r1', 'tab', 1],
      ['r1', 'mic', 1],
    ]);
    expect(streams.every((s) => s.track.stop.mock.calls.length === 1)).toBe(true);
    expect(recorder.activeRecordingId).toBeNull();
  });

  it('records the meeting alone when the mic is not allowed', async () => {
    const { recorder } = setup(true);
    const started = await recorder.start('r1', 'stream', true);
    expect(started.micIncluded).toBe(false);
    expect(started.micError).toMatch(/Allow microphone/);
  });

  it('reports when the tab stops sharing audio', async () => {
    const { recorder, streams, onEnded } = setup();
    await recorder.start('r1', 'stream', false);
    streams[0]?.track.dispatchEvent(new Event('ended'));
    await vi.waitFor(() => {
      expect(onEnded).toHaveBeenCalledWith('r1');
    });
  });
});
