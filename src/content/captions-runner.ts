import type { RequestPayload, ResponseData } from '@/shared/messages';
import { SpeakingTracker, type SpeakerInterval } from '@/shared/timeline';
import type { TranscriptSegment } from '@/shared/transcript';
import { CaptionTracker, findCaptionsRegion, readCaptionBlocks } from './captions';
import { SpeakingDetector, readParticipants } from './speakers';

export type SendUpdate = (
  payload: RequestPayload<'captions/update'>,
) => Promise<ResponseData<'captions/update'>>;

const SCAN_DELAY_MS = 250;
/** How often to check who Meet marks as speaking. */
const SPEAKER_SAMPLE_MS = 250;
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
  private detector: SpeakingDetector | null = null;
  private pending = new Map<string, TranscriptSegment>();
  private captionsDetected = false;
  private scanTimer: ReturnType<typeof setTimeout> | undefined;
  private flushTimer: ReturnType<typeof setInterval> | undefined;
  private lastSentAt = 0;
  private flushing = false;
  private sampleTimer: ReturnType<typeof setInterval> | undefined;
  private indicator = new SpeakingTracker('indicator');
  private captionActivity = new SpeakingTracker('captions');
  /** Speakers whose captions changed since the last sample. */
  private captionSpeakers = new Set<string>();
  private pendingActivity: SpeakerInterval[] = [];
  private participants = new Set<string>();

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
    this.indicator = new SpeakingTracker('indicator');
    this.captionActivity = new SpeakingTracker('captions');
    this.detector = new SpeakingDetector(this.doc, this.now);
    this.detector.start();
    this.sampleTimer = setInterval(() => {
      this.sampleSpeakers();
    }, SPEAKER_SAMPLE_MS);
    this.scan();
    void this.flush(true);
  }

  /** Stops watching. Changes not yet sent are sent first. */
  stop(): void {
    if (this.sessionId === null) return;
    this.scan();
    this.sampleSpeakers();
    // Close any ongoing intervals before the final flush.
    this.indicator.sample([], this.now());
    this.captionActivity.sample([], this.now());
    this.collectActivity();
    void this.flush(true);
    this.observer?.disconnect();
    clearTimeout(this.scanTimer);
    clearInterval(this.flushTimer);
    clearInterval(this.sampleTimer);
    this.detector?.stop();
    this.detector = null;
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
      this.captionSpeakers.add(segment.speaker);
      this.participants.add(segment.speaker);
    }
  }

  /** Records who is speaking now, from the highlight and from captions. */
  sampleSpeakers(): void {
    if (!this.tracker) return;
    const now = this.now();
    this.indicator.sample(this.detector?.activeSpeakers() ?? [], now);
    this.captionActivity.sample([...this.captionSpeakers], now);
    this.captionSpeakers.clear();
    for (const name of readParticipants(this.doc)) this.participants.add(name);
  }

  private collectActivity(): void {
    this.pendingActivity.push(...this.indicator.drain(), ...this.captionActivity.drain());
  }

  async flush(force = false): Promise<void> {
    const sessionId = this.sessionId;
    if (sessionId === null || this.flushing) return;
    this.collectActivity();
    const heartbeatDue = this.now() - this.lastSentAt >= HEARTBEAT_MS;
    if (
      this.pending.size === 0 &&
      this.pendingActivity.length === 0 &&
      !heartbeatDue &&
      !force
    ) {
      return;
    }

    const segments = [...this.pending.values()];
    const activity = this.pendingActivity;
    this.pending.clear();
    this.pendingActivity = [];
    this.flushing = true;
    try {
      const { active } = await this.sendUpdate({
        sessionId,
        captionsDetected: this.captionsDetected,
        segments,
        activity,
        participants: [...this.participants],
      });
      this.lastSentAt = this.now();
      if (!active && this.sessionId === sessionId) this.stop();
    } catch (error: unknown) {
      // Keep the segments for the next attempt (unless newer ones replaced them).
      for (const segment of segments) {
        if (!this.pending.has(segment.id)) this.pending.set(segment.id, segment);
      }
      this.pendingActivity.unshift(...activity);
      console.warn('[Standup AI] Could not send captions', error);
    } finally {
      this.flushing = false;
    }
  }
}
