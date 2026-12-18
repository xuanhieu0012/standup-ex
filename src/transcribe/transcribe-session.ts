import { buildTranscript, type TimedWord } from '@/shared/attribution';
import type { AudioStore, AudioTrack } from '@/shared/audio-store';
import type { CaptureSession } from '@/shared/session';
import { SELF_LABEL } from '@/shared/sorter';
import { findSpeechRegions, planChunks } from '@/shared/speech';
import type { TranscriptSegment } from '@/shared/transcript';
import { voiceFeatures } from '@/shared/voice';
import { isOwnName, undoubleName } from '@/shared/names';
import { buildWhisperPrompt, normalizeTickets, type Vocabulary } from '@/shared/vocabulary';
import type { TranscribeProgress } from './client';
import { isSilent, SAMPLE_RATE } from './decode';
import type { WhisperChunk, WhisperModelId } from './models';
import { dropLoops, loopedWordCount } from './loops';
import { chunksToWords } from './words';

export interface TranscribeDeps {
  store: AudioStore;
  decode: (blob: Blob) => Promise<Float32Array>;
  transcribe: (
    audio: Float32Array,
    model: WhisperModelId,
    onProgress: (progress: TranscribeProgress) => void,
    prompt: string,
  ) => Promise<WhisperChunk[]>;
}

export type SessionProgress = TranscribeProgress & {
  track: AudioTrack;
  /** Which piece of the recording (pieces are cut in pauses). */
  part: number;
  parts: number;
};

const NO_VOCABULARY: Vocabulary = { userName: '', teamMembers: [], vocabulary: [], ticketPrefixes: [] };

/**
 * Transcribes a session's recording (meeting tab, then your mic) and names
 * the speakers from the Meet timeline. Your mic is always you ("You", shown
 * as your name in the notes).
 *
 * Only the stretches with speech go to Whisper, in pieces cut at pauses, so
 * it doesn't invent words in silence or repeat words between pieces. The
 * team's names and terms prime Whisper, spoken ticket numbers are rewritten,
 * and lines whose voice doesn't match their name are flagged.
 */
export async function transcribeSession(
  session: CaptureSession,
  model: WhisperModelId,
  deps: TranscribeDeps,
  onProgress: (progress: SessionProgress) => void,
  vocabulary: Vocabulary = NO_VOCABULARY,
): Promise<TranscriptSegment[]> {
  const audio = session.audio;
  if (!audio) throw new Error('This session has no recording.');
  const prompt = buildWhisperPrompt(vocabulary);

  const transcribeTrack = async (track: AudioTrack) => {
    const blob = await deps.store.getTrack(audio.recordingId, track);
    if (!blob) return { samples: null, words: [] as TimedWord[] };
    const samples = await deps.decode(blob);
    if (samples.length === 0 || isSilent(samples)) return { samples: null, words: [] as TimedWord[] };

    const pieces = planChunks(findSpeechRegions(samples, SAMPLE_RATE), samples, SAMPLE_RATE);
    const words: TimedWord[] = [];
    for (const [index, piece] of pieces.entries()) {
      const offset = audio.startedAt + (piece.start / SAMPLE_RATE) * 1000;
      const run = async (withPrompt: string) =>
        chunksToWords(
          // slice() copies: the samples are handed over to the worker.
          await deps.transcribe(
            samples.slice(piece.start, piece.end),
            model,
            (progress) => {
              onProgress({ ...progress, track, part: index + 1, parts: pieces.length });
            },
            withPrompt,
          ),
          offset,
        );
      let pieceWords = await run(prompt);
      // Whisper got stuck repeating itself: the prompt can cause that, so
      // try once without it and keep whichever repeats less.
      if (prompt !== '' && loopedWordCount(pieceWords) > 0) {
        const plain = await run('');
        if (loopedWordCount(plain) < loopedWordCount(pieceWords)) pieceWords = plain;
      }
      words.push(...dropLoops(pieceWords));
    }
    return { samples, words };
  };

  const tab = await transcribeTrack('tab');
  const mic = audio.micIncluded ? await transcribeTrack('mic') : { samples: null, words: [] };
  const tabSamples = tab.samples;
  const toSample = (epochMs: number) => ((epochMs - audio.startedAt) / 1000) * SAMPLE_RATE;

  const segments = buildTranscript({
    tabWords: tab.words,
    micWords: mic.words,
    // Your own tile is left out: your voice comes from the microphone.
    intervals: session.activity
      .map((i) => ({ ...i, speaker: undoubleName(i.speaker) }))
      .filter((i) => !isOwnName(i.speaker, vocabulary.userName)),
    otherPeople: new Set(
      session.participants.map(undoubleName).filter((n) => !isOwnName(n, vocabulary.userName)),
    ).size,
    selfName: SELF_LABEL,
    idPrefix: `${session.id}-audio`,
    ...(tabSamples
      ? {
          voiceOf: (start: number, end: number) =>
            voiceFeatures(tabSamples, SAMPLE_RATE, toSample(start), toSample(end)),
        }
      : {}),
  });
  return vocabulary.ticketPrefixes.length === 0
    ? segments
    : segments.map((s) => ({ ...s, text: normalizeTickets(s.text, vocabulary.ticketPrefixes) }));
}
