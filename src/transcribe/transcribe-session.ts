import { buildTranscript, type TimedWord } from '@/shared/attribution';
import type { AudioStore, AudioTrack } from '@/shared/audio-store';
import { findHandoffs, openingSpeaker } from '@/shared/handoffs';
import type { CaptureSession } from '@/shared/session';
import { SELF_LABEL } from '@/shared/sorter';
import { trustedActivity } from '@/shared/timeline';
import type { TranscriptSegment } from '@/shared/transcript';
import type { TranscribeProgress } from './client';
import { isSilent } from './decode';
import type { WhisperChunk, WhisperModelId } from './models';
import { chunksToWords, collapseRepeats } from './words';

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
 * the speakers: from names called out between updates ("Mike." … "Ryan."),
 * captions labels and Meet's speaking highlight. Your mic is always you
 * ("You", shown as your name in the notes).
 */
export async function transcribeSession(
  session: CaptureSession,
  model: WhisperModelId,
  deps: TranscribeDeps,
  onProgress: (progress: SessionProgress) => void,
  userName = '',
): Promise<{ segments: TranscriptSegment[]; indicatorIgnored: boolean; handoffs: number }> {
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
    return collapseRepeats(chunksToWords(chunks, audio.startedAt));
  };

  const heard = await words('tab');
  const { handoffs, callWords } = findHandoffs(heard, session.participants, userName);
  // "Mike." is the host calling the next person, not part of anyone's update.
  const tabWords = heard.filter((_, i) => !callWords.has(i));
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
    handoffs: { handoffs, opening: openingSpeaker(handoffs, session.participants) },
  });
  return { segments, indicatorIgnored, handoffs: handoffs.length };
}
