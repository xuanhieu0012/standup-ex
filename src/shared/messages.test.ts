import { describe, expect, it } from 'vitest';
import {
  createEvent,
  createRequest,
  isExtensionEvent,
  isRequest,
  isWireResponse,
} from './messages';

describe('isRequest', () => {
  it('accepts a well-formed request', () => {
    expect(isRequest(createRequest('meet/get-active-tab', { windowId: 3 }))).toBe(
      true,
    );
  });

  it.each([
    ['null', null],
    ['a string', 'meet/get-active-tab'],
    ['an event', createEvent('meet/active-tab-changed', {
      windowId: 1,
      activeTab: { kind: 'no-meet' },
    })],
    ['an unknown type', { channel: 'request', type: 'nope', payload: {} }],
    ['a prototype key as type', { channel: 'request', type: 'toString', payload: {} }],
    ['a missing payload', { channel: 'request', type: 'meet/get-active-tab' }],
    ['a bad windowId', { channel: 'request', type: 'meet/get-active-tab', payload: { windowId: '3' } }],
  ])('rejects %s', (_label, message) => {
    expect(isRequest(message)).toBe(false);
  });
});

describe('isExtensionEvent', () => {
  it('accepts a well-formed event', () => {
    const event = createEvent('meet/active-tab-changed', {
      windowId: 1,
      activeTab: { kind: 'meet-call', tabId: 7, meetingCode: 'abc-defg-hij' },
    });
    expect(isExtensionEvent('meet/active-tab-changed', event)).toBe(true);
  });

  it('rejects an event with a malformed active tab', () => {
    expect(
      isExtensionEvent('meet/active-tab-changed', {
        channel: 'event',
        type: 'meet/active-tab-changed',
        payload: { windowId: 1, activeTab: { kind: 'meet-call', tabId: 7 } },
      }),
    ).toBe(false);
  });
});

describe('isWireResponse', () => {
  it.each([
    [{ ok: true, data: { kind: 'no-meet' } }, true],
    [{ ok: false, error: 'boom' }, true],
    [{ ok: false }, false],
    [{ ok: true }, false],
    [undefined, false],
  ])('%j -> %s', (message, expected) => {
    expect(isWireResponse(message)).toBe(expected);
  });
});
