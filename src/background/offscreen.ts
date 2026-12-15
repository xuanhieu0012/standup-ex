import { browser } from 'wxt/browser';
import type { OffscreenCommand, OffscreenReply } from '@/shared/messages';
import { CaptureError } from './capture';

const OFFSCREEN_URL = '/offscreen.html';

async function ensureOffscreenDocument(): Promise<void> {
  if (await browser.offscreen.hasDocument()) return;
  await browser.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: ['USER_MEDIA'],
    justification: 'Record the Google Meet tab for on-device transcription.',
  });
}

async function closeOffscreenDocument(): Promise<void> {
  if (await browser.offscreen.hasDocument()) await browser.offscreen.closeDocument();
}

function isReply(value: unknown): value is OffscreenReply {
  return typeof value === 'object' && value !== null && 'ok' in value;
}

async function send(command: OffscreenCommand): Promise<OffscreenReply> {
  const reply: unknown = await browser.runtime.sendMessage(command);
  if (!isReply(reply)) throw new CaptureError('The recorder did not answer. Try again.');
  if (!reply.ok) throw new CaptureError(`Could not record: ${reply.error}`);
  return reply;
}

/** Turns Chrome's tabCapture refusal into what to do about it. */
export function tabCaptureHelp(reason: string): string {
  if (/active stream/i.test(reason)) {
    return (
      'This tab is already being recorded or shared (by Standup AI or another extension). ' +
      'Stop that first, or reload the Meet tab, then press Start again.'
    );
  }
  if (/invoked|activeTab|permission/i.test(reason)) {
    return (
      'Chrome only lets Standup AI record a tab after you click its toolbar icon on that tab. ' +
      'With the Meet tab showing, click the Standup AI icon (even if the panel is already open), ' +
      `then press Start again. (Chrome said: ${reason})`
    );
  }
  return `Chrome would not let Standup AI record this tab. (Chrome said: ${reason})`;
}

export async function startRecorder(
  tabId: number,
  recordingId: string,
  includeMic: boolean,
): Promise<{ startedAt: number; micIncluded: boolean; micError: string | null }> {
  let streamId: string;
  try {
    streamId = await browser.tabCapture.getMediaStreamId({ targetTabId: tabId });
  } catch (error: unknown) {
    console.warn('[Standup AI] tabCapture refused', error);
    throw new CaptureError(tabCaptureHelp(error instanceof Error ? error.message : String(error)));
  }
  await ensureOffscreenDocument();
  const reply = await send({
    channel: 'offscreen-command',
    type: 'recorder/start',
    recordingId,
    streamId,
    includeMic,
  });
  if (!('startedAt' in reply)) throw new CaptureError('The recorder gave an unexpected answer.');
  return reply;
}

export async function stopRecorder(recordingId: string): Promise<{ stoppedAt: number }> {
  if (!(await browser.offscreen.hasDocument())) {
    throw new CaptureError('The recorder is gone (Chrome may have closed it).');
  }
  const reply = await send({ channel: 'offscreen-command', type: 'recorder/stop', recordingId });
  await closeOffscreenDocument();
  if (!('stoppedAt' in reply)) throw new CaptureError('The recorder gave an unexpected answer.');
  return reply;
}
