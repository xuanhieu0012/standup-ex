import { buildTranscript, type TimedWord } from '@/shared/attribution';
import type { AudioStore, AudioTrack } from '@/shared/audio-store';
import type { CaptureSession } from '@/shared/session';
import { SELF_LABEL } from '@/shared/sorter';
import { trustedActivity } from '@/shared/timeline';
import type { TranscriptSegment } from '@/shared/transcript';
import type { TranscribeProgress } from './client';
import { isSilent } from './decode';
import type { WhisperChunk, WhisperModelId } from './models';
import { chunksToWords } from './words';

export interface TranscribeDeps {
  store: AudioStore;
  decode: (blob: Blob) => Promise<Float32Array>;
  transcribe: (
    audio: Float32Array,
    model: WhisperModelId,
    onProgress: (progress: TranscribeProgress) => void,
  ) => Promise<WhisperChunk[]>;
}

export type SessionProgress = TranscribeProgress & { track: AudioTrack };

/**
 * Transcribes a session's recording (meeting tab, then your mic) and names
 * the speakers from the Meet timeline. Your mic is always you ("You", shown
 * as your name in the notes).
 */
export async function transcribeSession(
  session: CaptureSession,
  model: WhisperModelId,
  deps: TranscribeDeps,
  onProgress: (progress: SessionProgress) => void,
): Promise<{ segments: TranscriptSegment[]; indicatorIgnored: boolean }> {
  const audio = session.audio;
  if (!audio) throw new Error('This session has no recording.');

  const words = async (track: AudioTrack): Promise<TimedWord[]> => {
    const blob = await deps.store.getTrack(audio.recordingId, track);
    if (!blob) return [];
    const samples = await deps.decode(blob);
    if (samples.length === 0 || isSilent(samples)) return [];
    const chunks = await deps.transcribe(samples, model, (progress) => {
      onProgress({ ...progress, track });
    });
    return chunksToWords(chunks, audio.startedAt);
  };

  const tabWords = await words('tab');
  const micWords = audio.micIncluded ? await words('mic') : [];
  const { intervals, indicatorIgnored } = trustedActivity(
    session.activity,
    session.participants.length,
  );
  const segments = buildTranscript({
    tabWords,
    micWords,
    intervals,
    selfName: SELF_LABEL,
    idPrefix: `${session.id}-audio`,
  });
  return { segments, indicatorIgnored };
}
