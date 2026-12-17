import { browser } from 'wxt/browser';
import type { OffscreenCommand, OffscreenReply } from '@/shared/messages';
import { CaptureError } from './capture';
import { explainTabCaptureError } from './tab-capture-errors';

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

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function tabStreamId(tabId: number): Promise<string> {
  try {
    return await browser.tabCapture.getMediaStreamId({ targetTabId: tabId });
  } catch (first: unknown) {
    console.warn('[Standup AI] tabCapture refused', first);
    // A recorder left over from an earlier capture still holds the tab.
    // Nothing is recording now (a new capture is starting), so close it and
    // try once more.
    if (!/active stream/i.test(reasonOf(first)) || !(await browser.offscreen.hasDocument())) {
      throw new CaptureError(explainTabCaptureError(reasonOf(first)));
    }
    await closeOffscreenDocument();
    try {
      return await browser.tabCapture.getMediaStreamId({ targetTabId: tabId });
    } catch (second: unknown) {
      throw new CaptureError(explainTabCaptureError(reasonOf(second)));
    }
  }
}

export async function startRecorder(
  tabId: number,
  recordingId: string,
  includeMic: boolean,
): Promise<{ startedAt: number; micIncluded: boolean; micError: string | null }> {
  const streamId = await tabStreamId(tabId);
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
