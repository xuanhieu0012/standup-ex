import type { RequestPayload, ResponseData } from '@/shared/messages';
import type { TranscriptSegment } from '@/shared/transcript';
import { CaptionTracker, findCaptionsRegion, readCaptionBlocks } from './captions';

export type SendUpdate = (
  payload: RequestPayload<'captions/update'>,
) => Promise<ResponseData<'captions/update'>>;

const SCAN_DELAY_MS = 250;
const FLUSH_INTERVAL_MS = 1000;
/** Reports captions status even when nobody speaks. */
const HEARTBEAT_MS = 5000;

/**
 * Watches the page for captions while a session is active and sends changed
 * segments to the service worker, at most once a second.
 */
export class CaptionsRunner {
  private sessionId: string | null = null;
  private tracker: CaptionTracker | null = null;
  private observer: MutationObserver | null = null;
  private pending = new Map<string, TranscriptSegment>();
  private captionsDetected = false;
  private scanTimer: ReturnType<typeof setTimeout> | undefined;
  private flushTimer: ReturnType<typeof setInterval> | undefined;
  private lastSentAt = 0;
  private flushing = false;

  constructor(
    private readonly doc: Document,
    private readonly sendUpdate: SendUpdate,
    private readonly now: () => number = Date.now,
  ) {}

  get activeSessionId(): string | null {
    return this.sessionId;
  }

  start(sessionId: string): void {
    if (this.sessionId === sessionId) return;
    this.stop();
    this.sessionId = sessionId;
    this.tracker = new CaptionTracker(sessionId);
    this.observer = new MutationObserver(() => {
      this.scheduleScan();
    });
    this.observer.observe(this.doc.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    this.flushTimer = setInterval(() => void this.flush(), FLUSH_INTERVAL_MS);
    this.scan();
    void this.flush(true);
  }

  /** Stops watching. Changes not yet sent are sent first. */
  stop(): void {
    if (this.sessionId === null) return;
    this.scan();
    void this.flush(true);
    this.observer?.disconnect();
    clearTimeout(this.scanTimer);
    clearInterval(this.flushTimer);
    this.observer = null;
    this.tracker = null;
    this.sessionId = null;
  }

  private scheduleScan(): void {
    if (this.scanTimer !== undefined) return;
    this.scanTimer = setTimeout(() => {
      this.scanTimer = undefined;
      this.scan();
    }, SCAN_DELAY_MS);
  }

  scan(): void {
    if (!this.tracker) return;
    const region = findCaptionsRegion(this.doc);
    this.captionsDetected = region !== null;
    if (!region) return;
    for (const segment of this.tracker.scan(readCaptionBlocks(region), this.now())) {
      this.pending.set(segment.id, segment);
    }
  }

  async flush(force = false): Promise<void> {
    const sessionId = this.sessionId;
    if (sessionId === null || this.flushing) return;
    const heartbeatDue = this.now() - this.lastSentAt >= HEARTBEAT_MS;
    if (this.pending.size === 0 && !heartbeatDue && !force) return;

    const segments = [...this.pending.values()];
    this.pending.clear();
    this.flushing = true;
    try {
      const { active } = await this.sendUpdate({
        sessionId,
        captionsDetected: this.captionsDetected,
        segments,
      });
      this.lastSentAt = this.now();
      if (!active && this.sessionId === sessionId) this.stop();
    } catch (error: unknown) {
      // Keep the segments for the next attempt (unless newer ones replaced them).
      for (const segment of segments) {
        if (!this.pending.has(segment.id)) this.pending.set(segment.id, segment);
      }
      console.warn('[Standup AI] Could not send captions', error);
    } finally {
      this.flushing = false;
    }
  }
}
