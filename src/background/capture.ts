import { parseMeetUrl } from '@/shared/meet';
import type { ContentCommand, RequestPayload, ResponseData } from '@/shared/messages';
import type { CaptureSession } from '@/shared/session';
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
}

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

  start(tabId: number): Promise<ResponseData<'capture/start'>> {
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
        notes: null,
        notesGeneratedAt: null,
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
      if (
        session?.status !== 'capturing' ||
        session.id !== payload.sessionId ||
        session.tabId !== tabId
      ) {
        return { active: false };
      }
      await this.deps.saveSession({
        ...session,
        captionsDetected: payload.captionsDetected,
        segments: upsertSegments(session.segments, payload.segments),
      });
      return { active: true };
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
    await this.deps.saveSession({
      ...session,
      status: 'stopped',
      stoppedAt: this.deps.now(),
    });
    if (!tabStillOpen) return;
    try {
      await this.deps.sendContentCommand(session.tabId, {
        channel: 'content-command',
        type: 'stop',
        sessionId: session.id,
      });
    } catch {
      // The tab navigated away or the script is gone: nothing left to stop.
    }
  }
}
