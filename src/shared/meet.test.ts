import { describe, expect, it } from 'vitest';
import { parseMeetUrl } from './meet';

describe('parseMeetUrl', () => {
  it.each([
    'https://meet.google.com/abc-defg-hij',
    'https://meet.google.com/abc-defg-hij/',
    'https://meet.google.com/abc-defg-hij?authuser=1',
    'https://meet.google.com/ABC-DEFG-HIJ',
  ])('recognises a call: %s', (url) => {
    expect(parseMeetUrl(url)).toEqual({
      kind: 'meet-call',
      meetingCode: 'abc-defg-hij',
    });
  });

  it.each([
    'https://meet.google.com/',
    'https://meet.google.com/landing',
    'https://meet.google.com/new',
    'https://meet.google.com/abc-defg-hij/extra',
    'https://meet.google.com/abc-defg-hijk',
  ])('treats other Meet pages as Meet home: %s', (url) => {
    expect(parseMeetUrl(url)).toEqual({ kind: 'meet-home' });
  });

  it.each([
    undefined,
    '',
    'not a url',
    'http://meet.google.com/abc-defg-hij',
    'https://evil.example/meet.google.com/abc-defg-hij',
    'https://meet.google.com.evil.example/abc-defg-hij',
    'https://zoom.us/j/123',
  ])('rejects non-Meet URLs: %s', (url) => {
    expect(parseMeetUrl(url)).toEqual({ kind: 'not-meet' });
  });
});
