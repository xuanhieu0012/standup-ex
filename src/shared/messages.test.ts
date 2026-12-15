import { describe, expect, it } from 'vitest';
import {
  createEvent,
  createRequest,
  isContentCommand,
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
    ['extra keys on capture/stop', { channel: 'request', type: 'capture/stop', payload: { x: 1 } }],
    ['malformed segments', { channel: 'request', type: 'captions/update', payload: { sessionId: 's', captionsDetected: true, segments: [{ id: 1 }] } }],
  ])('rejects %s', (_label, message) => {
    expect(isRequest(message)).toBe(false);
  });
});

describe('isRequest: captions/update', () => {
  it('accepts a well-formed caption update', () => {
    expect(
      isRequest(
        createRequest('captions/update', {
          sessionId: 's',
          captionsDetected: true,
          segments: [{ id: 'a', speaker: 'Ana', text: 'hi', startedAt: 1 }],
          activity: [{ speaker: 'Ana', start: 0, end: 500, source: 'indicator' }],
          participants: ['Ana'],
        }),
      ),
    ).toBe(true);
  });
});

describe('isContentCommand', () => {
  it('accepts start/stop commands only', () => {
    expect(isContentCommand({ channel: 'content-command', type: 'stop', sessionId: 's' })).toBe(true);
    expect(isContentCommand({ channel: 'content-command', type: 'pause', sessionId: 's' })).toBe(false);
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
