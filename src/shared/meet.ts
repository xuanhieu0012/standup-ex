/**
 * Google Meet URL recognition.
 *
 * A meeting URL looks like https://meet.google.com/abc-defg-hij (optionally
 * followed by a query string such as ?authuser=0). Any other page on
 * meet.google.com (home page, /landing, /new) is Meet, but not a call.
 */

export type MeetUrlInfo =
  | { kind: 'not-meet' }
  | { kind: 'meet-home' }
  | { kind: 'meet-call'; meetingCode: string };

const MEET_HOST = 'meet.google.com';
const MEETING_CODE_PATH = /^\/([a-z]{3}-[a-z]{4}-[a-z]{3})\/?$/;

export function parseMeetUrl(url: string | undefined): MeetUrlInfo {
  if (url === undefined) return { kind: 'not-meet' };

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { kind: 'not-meet' };
  }

  if (parsed.protocol !== 'https:' || parsed.hostname !== MEET_HOST) {
    return { kind: 'not-meet' };
  }

  const match = MEETING_CODE_PATH.exec(parsed.pathname.toLowerCase());
  const meetingCode = match?.[1];
  return meetingCode === undefined
    ? { kind: 'meet-home' }
    : { kind: 'meet-call', meetingCode };
}
