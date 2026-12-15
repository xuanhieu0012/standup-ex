import { describe, expect, it, vi } from 'vitest';
import { createRequest } from '@/shared/messages';
import { createRequestHandler } from './request-handler';

describe('createRequestHandler', () => {
  it('routes a request to its handler and wraps the result', async () => {
    const getActiveTab = vi
      .fn()
      .mockResolvedValue({ kind: 'meet-home', tabId: 1 });
    const handle = createRequestHandler({ 'meet/get-active-tab': getActiveTab });

    const response = await handle(
      createRequest('meet/get-active-tab', { windowId: 5 }),
    );

    expect(getActiveTab).toHaveBeenCalledWith({ windowId: 5 });
    expect(response).toEqual({ ok: true, data: { kind: 'meet-home', tabId: 1 } });
  });

  it('turns a thrown error into an error response', async () => {
    const handle = createRequestHandler({
      'meet/get-active-tab': () => Promise.reject(new Error('No such window')),
    });

    await expect(
      handle(createRequest('meet/get-active-tab', { windowId: 5 })),
    ).resolves.toEqual({ ok: false, error: 'No such window' });
  });
});
