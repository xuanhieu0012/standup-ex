import { describe, expect, it, vi } from 'vitest';
import { createRequest } from '@/shared/messages';
import { createRequestHandler, type RequestHandlers } from './request-handler';

function handlers(overrides: Partial<RequestHandlers> = {}): RequestHandlers {
  const unused = () => Promise.reject(new Error('unused'));
  return {
    'meet/get-active-tab': unused,
    'capture/start': unused,
    'recorder/ended': unused,
    'capture/stop': unused,
    'captions/update': unused,
    ...overrides,
  };
}

describe('createRequestHandler', () => {
  it('routes a request with its context to its handler', async () => {
    const start = vi.fn().mockResolvedValue({ sessionId: 's' });
    const handle = createRequestHandler(handlers({ 'capture/start': start }));

    const response = await handle(createRequest('capture/start', { tabId: 5, mode: 'captions', includeMic: false }), { meetTabId: undefined });

    expect(start).toHaveBeenCalledWith({ tabId: 5, mode: 'captions', includeMic: false }, { meetTabId: undefined });
    expect(response).toEqual({ ok: true, data: { sessionId: 's' } });
  });

  it('turns a thrown error into an error response via describeError', async () => {
    const handle = createRequestHandler(
      handlers({ 'capture/stop': () => Promise.reject(new Error('internal detail')) }),
      () => 'Friendly message',
    );
    await expect(handle(createRequest('capture/stop', {}), {})).resolves.toEqual({
      ok: false,
      error: 'Friendly message',
    });
  });
});
