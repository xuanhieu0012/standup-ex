import { describe, expect, it } from 'vitest';
import { isFromOwnExtensionPage, meetTabIdOf } from './sender';

const ID = 'abcdefghijklmnop';
const ORIGIN = `chrome-extension://${ID}/`;

describe('isFromOwnExtensionPage', () => {
  it('accepts the side panel, in the side panel or a tab', () => {
    expect(
      isFromOwnExtensionPage({ id: ID, url: `${ORIGIN}sidepanel.html` }, ID, ORIGIN),
    ).toBe(true);
  });

  it('rejects content scripts (sender url is the web page)', () => {
    expect(
      isFromOwnExtensionPage(
        { id: ID, url: 'https://meet.google.com/abc-defg-hij' },
        ID,
        ORIGIN,
      ),
    ).toBe(false);
  });

  it('rejects other extensions', () => {
    expect(
      isFromOwnExtensionPage(
        { id: 'other', url: 'chrome-extension://other/page.html' },
        ID,
        ORIGIN,
      ),
    ).toBe(false);
  });
});

describe('meetTabIdOf', () => {
  it('returns the tab id for this extension in a Meet tab', () => {
    expect(meetTabIdOf({ id: ID, url: 'https://meet.google.com/abc-defg-hij', tab: { id: 4 } }, ID)).toBe(4);
  });

  it.each([
    ['another extension', { id: 'x', url: 'https://meet.google.com/abc-defg-hij', tab: { id: 4 } }],
    ['a non-Meet page', { id: ID, url: 'https://example.com/', tab: { id: 4 } }],
    ['an extension page', { id: ID, url: `${ORIGIN}sidepanel.html` }],
  ])('rejects %s', (_label, sender) => {
    expect(meetTabIdOf(sender, ID)).toBeUndefined();
  });
});
