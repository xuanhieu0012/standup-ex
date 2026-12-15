import { describe, expect, it } from 'vitest';
import { isFromOwnExtensionPage } from './sender';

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
