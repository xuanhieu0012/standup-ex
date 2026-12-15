import type { AudioStore, AudioTrack } from '@/shared/audio-store';

/** Opus in WebM: small, and every Chrome can record and decode it. */
const MIME_TYPE = 'audio/webm;codecs=opus';
/** Save a chunk every second, so a crash loses at most a second. */
const TIMESLICE_MS = 1000;

export interface RecorderDeps {
  store: AudioStore;
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  createAudioContext: () => AudioContext;
  createMediaRecorder: (stream: MediaStream) => MediaRecorder;
  now: () => number;
  /** Called when the tab's audio ends without Stop (e.g. the tab closed). */
  onEnded: (recordingId: string) => void;
}

interface TrackRecorder {
  track: AudioTrack;
  recorder: MediaRecorder;
  writes: Promise<void>;
}

/** Constraints for a tab stream id from chrome.tabCapture.getMediaStreamId. */
function tabConstraints(streamId: string): MediaStreamConstraints {
  // Chrome's legacy constraint form, the only one tab capture accepts.
  const audio = { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } };
  return { audio, video: false } as unknown as MediaStreamConstraints;
}

function describe(error: unknown): string {
  if (error instanceof DOMException && error.name === 'NotAllowedError') {
    return 'Microphone access is not allowed for Standup AI. Use “Allow microphone” in the side panel.';
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * Records the Meet tab's audio and, separately, your microphone, into
 * IndexedDB. Two tracks, so your own voice can be named without guessing.
 * Capturing a tab mutes it, so its audio is played back to you as well.
 */
export class Recorder {
  private recordingId: string | null = null;
  private tracks: TrackRecorder[] = [];
  private streams: MediaStream[] = [];
  private context: AudioContext | null = null;
  private stopping = false;

  constructor(private readonly deps: RecorderDeps) {}

  get activeRecordingId(): string | null {
    return this.recordingId;
  }

  async start(
    recordingId: string,
    streamId: string,
    includeMic: boolean,
  ): Promise<{ startedAt: number; micIncluded: boolean; micError: string | null }> {
    if (this.recordingId !== null) await this.stop(this.recordingId);
    await this.deps.store.deleteAllExcept(null);

    const tabStream = await this.deps.getUserMedia(tabConstraints(streamId));
    this.streams.push(tabStream);
    // Keep hearing the meeting while it is captured.
    this.context = this.deps.createAudioContext();
    this.context.createMediaStreamSource(tabStream).connect(this.context.destination);

    let micStream: MediaStream | null = null;
    let micError: string | null = null;
    if (includeMic) {
      try {
        micStream = await this.deps.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        });
        this.streams.push(micStream);
      } catch (error: unknown) {
        micError = `Recording the meeting without your microphone. ${describe(error)}`;
      }
    }

    this.recordingId = recordingId;
    this.stopping = false;
    this.tracks = [this.record('tab', tabStream, recordingId)];
    if (micStream) this.tracks.push(this.record('mic', micStream, recordingId));

    for (const track of tabStream.getAudioTracks()) {
      track.addEventListener('ended', () => {
        if (!this.stopping && this.recordingId === recordingId) {
          void this.stop(recordingId).then(() => {
            this.deps.onEnded(recordingId);
          });
        }
      });
    }

    return { startedAt: this.deps.now(), micIncluded: micStream !== null, micError };
  }

  /** Stops recording and resolves once every chunk is saved. */
  async stop(recordingId: string): Promise<{ stoppedAt: number }> {
    const stoppedAt = this.deps.now();
    if (this.recordingId !== recordingId) return { stoppedAt };
    this.stopping = true;
    await Promise.all(
      this.tracks.map(
        ({ recorder }) =>
          new Promise<void>((resolve) => {
            if (recorder.state === 'inactive') {
              resolve();
              return;
            }
            recorder.addEventListener('stop', () => {
              resolve();
            });
            recorder.stop();
          }),
      ),
    );
    // `dataavailable` for the last chunk fires before `stop`.
    await Promise.all(this.tracks.map(({ writes }) => writes));
    for (const stream of this.streams) {
      for (const track of stream.getTracks()) track.stop();
    }
    await this.context?.close();
    this.context = null;
    this.streams = [];
    this.tracks = [];
    this.recordingId = null;
    return { stoppedAt };
  }

  private record(track: AudioTrack, stream: MediaStream, recordingId: string): TrackRecorder {
    const recorder = this.deps.createMediaRecorder(stream);
    const entry: TrackRecorder = { track, recorder, writes: Promise.resolve() };
    let seq = 0;
    recorder.addEventListener('dataavailable', (event: BlobEvent) => {
      if (event.data.size === 0) return;
      const index = seq;
      seq += 1;
      entry.writes = entry.writes.then(() =>
        this.deps.store.putChunk(recordingId, track, index, event.data).catch((error: unknown) => {
          console.error('[Standup AI] Could not save audio', error);
        }),
      );
    });
    recorder.start(TIMESLICE_MS);
    return entry;
  }
}

export function createMediaRecorder(stream: MediaStream): MediaRecorder {
  return new MediaRecorder(
    stream,
    MediaRecorder.isTypeSupported(MIME_TYPE) ? { mimeType: MIME_TYPE } : {},
  );
}
