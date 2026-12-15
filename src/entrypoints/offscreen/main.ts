/**
 * Offscreen document: the only place an MV3 extension can hold a media
 * stream. It records the Meet tab (and mic) when the service worker says so.
 */
import { browser } from 'wxt/browser';
import { AudioStore, openAudioDb } from '@/shared/audio-store';
import { isOffscreenCommand, type OffscreenReply } from '@/shared/messages';
import { sendRequest } from '@/shared/send-request';
import { Recorder, createMediaRecorder } from '@/offscreen/recorder';

const recorder = openAudioDb().then(
  (db) =>
    new Recorder({
      store: new AudioStore(db),
      getUserMedia: (constraints) => navigator.mediaDevices.getUserMedia(constraints),
      createAudioContext: () => new AudioContext(),
      createMediaRecorder,
      now: () => Date.now(),
      onEnded: (recordingId) => {
        void sendRequest('recorder/ended', { recordingId, error: null }).catch(() => undefined);
      },
    }),
);

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== browser.runtime.id || !isOffscreenCommand(message)) return false;

  const reply = async (): Promise<OffscreenReply> => {
    try {
      const r = await recorder;
      if (message.type === 'recorder/start') {
        return { ok: true, ...(await r.start(message.recordingId, message.streamId, message.includeMic)) };
      }
      return { ok: true, ...(await r.stop(message.recordingId)) };
    } catch (error: unknown) {
      console.error('[Standup AI] Recorder failed', error);
      return { ok: false, error: errorText(error) };
    }
  };
  void reply().then(sendResponse);
  return true;
});
