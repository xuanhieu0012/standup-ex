import { useEffect, useRef, useState } from 'react';
import { AudioStore, openAudioDb, type AudioTrack } from '@/shared/audio-store';
import type { CaptureSession, Settings } from '@/shared/session';
import { saveSettings, updateSession } from '@/shared/storage';
import { WhisperClient } from '@/transcribe/client';
import { decodeToMono16k } from '@/transcribe/decode';
import {
  DEFAULT_MODEL,
  WHISPER_MODELS,
  isWhisperModelId,
  type WhisperModelId,
} from '@/transcribe/models';
import { transcribeSession, type SessionProgress } from '@/transcribe/transcribe-session';
import { errorMessage } from './format';

let storePromise: Promise<AudioStore> | null = null;
function audioStore(): Promise<AudioStore> {
  storePromise ??= openAudioDb().then((db) => new AudioStore(db));
  return storePromise;
}

const TRACK_LABEL: Record<AudioTrack, string> = { tab: 'meeting', mic: 'your microphone' };

function describeProgress(progress: SessionProgress): string {
  if (progress.stage === 'loading') {
    const pct = progress.total > 0 ? Math.round((progress.loaded / progress.total) * 100) : 0;
    return `Downloading the speech model (first time only)… ${String(pct)}%`;
  }
  const where = progress.device === 'webgpu' ? 'GPU' : 'CPU';
  return `Transcribing ${TRACK_LABEL[progress.track]} on this device (${where})…`;
}

/** Object URLs for the recorded tracks, revoked when they change. */
function useTrackUrls(recordingId: string | null, ready: boolean) {
  const [urls, setUrls] = useState<Partial<Record<AudioTrack, string>>>({});
  useEffect(() => {
    if (recordingId === null || !ready) return;
    let cancelled = false;
    const created: string[] = [];
    void audioStore().then(async (store) => {
      const next: Partial<Record<AudioTrack, string>> = {};
      for (const track of ['tab', 'mic'] as const) {
        const blob = await store.getTrack(recordingId, track);
        if (blob) {
          const url = URL.createObjectURL(blob);
          created.push(url);
          next[track] = url;
        }
      }
      if (!cancelled) setUrls(next);
    });
    return () => {
      cancelled = true;
      for (const url of created) URL.revokeObjectURL(url);
    };
  }, [recordingId, ready]);
  return urls;
}

export function AudioPanel({
  session,
  settings,
}: {
  session: CaptureSession;
  settings: Settings;
}) {
  const audio = session.audio;
  const done = session.status === 'stopped' && audio !== null && audio.status !== 'recording';
  const urls = useTrackUrls(audio?.recordingId ?? null, done);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const client = useRef<WhisperClient | null>(null);
  const model: WhisperModelId = isWhisperModelId(settings.whisperModel)
    ? settings.whisperModel
    : DEFAULT_MODEL;

  useEffect(
    () => () => {
      client.current?.dispose();
    },
    [],
  );

  if (!audio || !done) return null;
  const hasAudio = urls.tab !== undefined || urls.mic !== undefined;
  const transcribed = session.segments.length > 0;
  const uncertain = session.segments.filter((s) => s.uncertain === true).length;

  async function transcribe() {
    setError(null);
    setProgress('Preparing the recording…');
    try {
      client.current ??= new WhisperClient();
      const whisper = client.current;
      setNotice(null);
      const { segments, indicatorIgnored, handoffs } = await transcribeSession(
        session,
        model,
        {
          store: await audioStore(),
          decode: decodeToMono16k,
          transcribe: (samples, id, onProgress) => whisper.transcribe(samples, id, onProgress),
        },
        (p) => {
          setProgress(describeProgress(p));
        },
        settings.userName,
      );
      await updateSession((s) => (s.id === session.id ? { ...s, segments } : s));
      if (segments.length === 0) setError('No speech found in the recording.');
      if (indicatorIgnored) {
        setNotice(
          'Meet’s speaker highlight looked wrong (it stayed on one person), so it was not used for names.' +
            (handoffs > 0
              ? ' Names come from who was called on to speak next.'
              : session.captionsDetected === true
                ? ' Names come from captions where they were shown.'
                : ' Turn on captions in Meet next time for reliable names.'),
        );
      }
    } catch (e: unknown) {
      setError(`Transcription failed: ${errorMessage(e)}`);
    } finally {
      setProgress(null);
    }
  }

  return (
    <section className="card" aria-labelledby="audio-heading">
      <header className="card__header">
        <h2 id="audio-heading">Recording</h2>
      </header>

      {audio.status === 'failed' && (
        <p className="callout callout--warn" role="status">
          {audio.error ?? 'The recording stopped unexpectedly.'}
          {hasAudio ? ' What was saved is below.' : ''}
        </p>
      )}

      {urls.tab && (
        <div className="track">
          <span className="muted">Meeting</span>
          <audio controls src={urls.tab} preload="metadata" />
          <a className="button button--small" href={urls.tab} download={`standup-${session.meetingCode}-meeting.webm`}>
            Download
          </a>
        </div>
      )}
      {urls.mic && (
        <div className="track">
          <span className="muted">Your mic</span>
          <audio controls src={urls.mic} preload="metadata" />
          <a className="button button--small" href={urls.mic} download={`standup-${session.meetingCode}-mic.webm`}>
            Download
          </a>
        </div>
      )}

      {hasAudio && (
        <>
          <div className="controls controls--wrap">
            <label htmlFor="whisper-model" className="muted">
              Model
            </label>
            <select
              id="whisper-model"
              value={model}
              disabled={progress !== null}
              onChange={(e) => {
                void saveSettings({ ...settings, whisperModel: e.target.value });
              }}
            >
              {WHISPER_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="button--primary"
              disabled={progress !== null}
              onClick={() => void transcribe()}
            >
              {transcribed ? 'Transcribe again' : 'Transcribe on this device'}
            </button>
          </div>
          {progress && (
            <p className="muted" role="status" aria-live="polite">
              {progress}
            </p>
          )}
          {!progress && !transcribed && (
            <p className="muted">
              The speech model downloads once from Hugging Face; the audio
              never leaves your computer.
            </p>
          )}
          {!progress && notice && (
            <p className="callout callout--warn" role="status">
              {notice}
            </p>
          )}
          {!progress && session.captionsDetected !== true && !transcribed && (
            <p className="muted">
              Captions were off, so names are guessed from Meet’s speaker
              highlight. With captions on, names come from the caption labels.
            </p>
          )}
          {!progress && uncertain > 0 && (
            <p className="callout callout--warn" role="status">
              {String(uncertain)} turn{uncertain === 1 ? '' : 's'} may have the
              wrong name. Check the highlighted lines in the transcript.
            </p>
          )}
        </>
      )}

      {error && (
        <p className="callout callout--error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
