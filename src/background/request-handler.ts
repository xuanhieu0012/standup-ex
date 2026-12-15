import type {
  Request,
  RequestPayload,
  RequestType,
  Response,
  ResponseData,
} from '@/shared/messages';

export type RequestHandlers = {
  [K in RequestType]: (payload: RequestPayload<K>) => Promise<ResponseData<K>>;
};

/**
 * Builds the service worker's request dispatcher. The `RequestHandlers` type
 * makes the compiler insist on one handler per request type. Errors thrown by
 * a handler become `{ ok: false }` responses instead of leaving the caller
 * waiting.
 */
export function createRequestHandler(handlers: RequestHandlers) {
  return async function handleRequest<T extends RequestType>(
    request: Request<T>,
  ): Promise<Response<T>> {
    const handler: RequestHandlers[T] = handlers[request.type];
    try {
      return { ok: true, data: await handler(request.payload) };
    } catch (error: unknown) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  };
}
