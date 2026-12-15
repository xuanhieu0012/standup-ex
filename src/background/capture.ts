import { parseMeetUrl } from '@/shared/meet';
import type {
  CaptureMode,
  ContentCommand,
  RequestPayload,
  ResponseData,
} from '@/shared/messages';
import type { CaptureSession } from '@/shared/session';
import { mergeIntervals } from '@/shared/timeline';
import { upsertSegments } from '@/shared/transcript';

export interface CaptureDeps {
  now: () => number;
  newId: () => string;
  loadSession: () => Promise<CaptureSession | null>;
  saveSession: (session: CaptureSession) => Promise<void>;
  getTabUrl: (tabId: number) => Promise<string | undefined>;
  /** Injects the captions script into the tab (a no-op if already there). */
  injectCaptionsScript: (tabId: number) => Promise<void>;
  sendContentCommand: (tabId: number, command: ContentCommand) => Promise<void>;
  /** Starts recording the tab (and mic) in the offscreen document. */
  startRecorder: (
    tabId: number,
    recordingId: string,
    includeMic: boolean,
  ) => Promise<{ startedAt: number; micIncluded: boolean; micError: string | null }>;
  /** Stops the recorder once every chunk is saved. */
  stopRecorder: (recordingId: string) => Promise<{ stoppedAt: number }>;
}

export interface StartOptions {
  mode: CaptureMode;
  includeMic: boolean;
}

/** How long after Stop the captions script's final flush is still taken. */
const LATE_UPDATE_MS = 5000;

/** A user-facing error: its message is shown in the side panel as-is. */
export class CaptureError extends Error {}

/**
 * Owns the capture session: one standup transcript at a time, persisted in
 * storage so it survives the service worker being stopped. Every operation is
 * queued, so caption updates and start/stop never interleave.
 */
export class CaptureController {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly deps: CaptureDeps) {}

  private serialise<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  start(
    tabId: number,
    { mode, includeMic }: StartOptions = { mode: 'captions', includeMic: false },
  ): Promise<ResponseData<'capture/start'>> {
    return this.serialise(async () => {
      const info = parseMeetUrl(await this.deps.getTabUrl(tabId));
      if (info.kind !== 'meet-call') {
        throw new CaptureError('That tab is no longer in a Google Meet call.');
      }

      const previous = await this.deps.loadSession();
      if (previous?.status === 'capturing') {
        await this.stopSession(previous);
      }

      const session: CaptureSession = {
        id: this.deps.newId(),
        tabId,
        meetingCode: info.meetingCode,
        status: 'capturing',
        startedAt: this.deps.now(),
        stoppedAt: null,
        captionsDetected: null,
        segments: [],
        mode,
        activity: [],
        participants: [],
        audio: null,
      };

      try {
        await this.deps.injectCaptionsScript(tabId);
        await this.deps.sendContentCommand(tabId, {
          channel: 'content-command',
          type: 'start',
          sessionId: session.id,
        });
      } catch (error: unknown) {
        console.error('[Standup AI] Could not start captions script', error);
        throw new CaptureError(
          'Could not connect to the Meet tab. Reload the Meet tab and try again.',
        );
      }

      if (mode === 'audio') {
        const recordingId = this.deps.newId();
        try {
          const started = await this.deps.startRecorder(tabId, recordingId, includeMic);
          session.audio = {
            recordingId,
            status: 'recording',
            error: started.micError,
            micIncluded: started.micIncluded,
            startedAt: started.startedAt,
            stoppedAt: null,
          };
        } catch (error: unknown) {
          await this.sendStop(tabId, session.id);
          throw error instanceof CaptureError
            ? error
            : new CaptureError(
                `Could not record the Meet tab: ${error instanceof Error ? error.message : String(error)}`,
              );
        }
      }

      await this.deps.saveSession(session);
      return { sessionId: session.id };
    });
  }

  stop(): Promise<ResponseData<'capture/stop'>> {
    return this.serialise(async () => {
      const session = await this.deps.loadSession();
      if (session?.status !== 'capturing') return { stopped: false };
      await this.stopSession(session);
      return { stopped: true };
    });
  }

  captionsUpdate(
    tabId: number,
    payload: RequestPayload<'captions/update'>,
  ): Promise<ResponseData<'captions/update'>> {
    return this.serialise(async () => {
      const session = await this.deps.loadSession();
      if (session?.id !== payload.sessionId || session.tabId !== tabId) {
        return { active: false };
      }
      const late =
        session.status === 'stopped' &&
        session.stoppedAt !== null &&
        this.deps.now() - session.stoppedAt <= LATE_UPDATE_MS;
      if (session.status !== 'capturing' && !late) return { active: false };
      await this.deps.saveSession({
        ...session,
        captionsDetected: payload.captionsDetected,
        // In audio mode the transcript comes from the recording; captions
        // only help name the speakers (through `activity`).
        segments:
          session.mode === 'captions'
            ? upsertSegments(session.segments, payload.segments)
            : session.segments,
        activity: mergeIntervals(session.activity, payload.activity),
        participants: [...new Set([...session.participants, ...payload.participants])],
      });
      return { active: !late };
    });
  }

  /** The offscreen recorder stopped on its own (its stream ended). */
  recorderEnded(
    payload: RequestPayload<'recorder/ended'>,
  ): Promise<ResponseData<'recorder/ended'>> {
    return this.serialise(async () => {
      const session = await this.deps.loadSession();
      const audio = session?.audio;
      if (!session || audio?.recordingId !== payload.recordingId || audio.status !== 'recording') {
        return { ok: true };
      }
      const ended: CaptureSession = {
        ...session,
        audio: {
          ...audio,
          status: payload.error === null ? 'recorded' : 'failed',
          error: payload.error,
          stoppedAt: this.deps.now(),
        },
      };
      if (session.status === 'capturing') await this.stopSession(ended);
      else await this.deps.saveSession(ended);
      return { ok: true };
    });
  }

  /** Stops capturing if the tab closed or left the meeting being captured. */
  tabChanged(tabId: number, url: string | undefined | null): Promise<void> {
    return this.serialise(async () => {
      const session = await this.deps.loadSession();
      if (session?.status !== 'capturing' || session.tabId !== tabId) return;
      if (url !== null) {
        const info = parseMeetUrl(url);
        // Chrome hides the URL of non-Meet pages (undefined): that's leaving.
        if (info.kind === 'meet-call' && info.meetingCode === session.meetingCode) {
          return;
        }
      }
      await this.stopSession(session, url !== null);
    });
  }

  /**
   * After the captured tab reloads the same meeting, the captions script is
   * gone: inject it again and resume the session.
   */
  tabLoaded(tabId: number, url: string | undefined): Promise<void> {
    return this.serialise(async () => {
      const session = await this.deps.loadSession();
      if (session?.status !== 'capturing' || session.tabId !== tabId) return;
      const info = parseMeetUrl(url);
      if (info.kind !== 'meet-call' || info.meetingCode !== session.meetingCode) {
        return;
      }
      try {
        await this.deps.injectCaptionsScript(tabId);
        await this.deps.sendContentCommand(tabId, {
          channel: 'content-command',
          type: 'start',
          sessionId: session.id,
        });
      } catch (error: unknown) {
        console.error('[Standup AI] Could not resume captions script', error);
        await this.stopSession(session);
      }
    });
  }

  private async stopSession(
    session: CaptureSession,
    tabStillOpen = true,
  ): Promise<void> {
    // The captions script's final flush arrives after this; captionsUpdate
    // still takes it for a few seconds (see LATE_UPDATE_MS).
    if (tabStillOpen) await this.sendStop(session.tabId, session.id);
    const audio = session.audio?.status === 'recording' ? await this.stopAudio(session.audio) : session.audio;
    await this.deps.saveSession({
      ...session,
      status: 'stopped',
      stoppedAt: this.deps.now(),
      audio,
    });
  }

  private async stopAudio(
    audio: NonNullable<CaptureSession['audio']>,
  ): Promise<CaptureSession['audio']> {
    try {
      const { stoppedAt } = await this.deps.stopRecorder(audio.recordingId);
      return { ...audio, status: 'recorded', stoppedAt };
    } catch (error: unknown) {
      console.error('[Standup AI] Could not stop the recorder', error);
      return {
        ...audio,
        status: 'failed',
        error: 'The recording did not finish saving.',
        stoppedAt: this.deps.now(),
      };
    }
  }

  private async sendStop(tabId: number, sessionId: string): Promise<void> {
    try {
      await this.deps.sendContentCommand(tabId, {
        channel: 'content-command',
        type: 'stop',
        sessionId,
      });
    } catch {
      // The tab navigated away or the script is gone: nothing left to stop.
    }
  }
}
