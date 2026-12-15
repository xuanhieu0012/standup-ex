import type {
  AnyRequest,
  Request,
  RequestPayload,
  RequestType,
  Response,
  ResponseData,
} from '@/shared/messages';

/** Who sent a request, as established by the service worker. */
export interface RequestContext {
  /** Set when the sender is this extension's script in a Meet tab. */
  meetTabId?: number | undefined;
}

export type RequestHandlers = {
  [K in RequestType]: (
    payload: RequestPayload<K>,
    context: RequestContext,
  ) => Promise<ResponseData<K>>;
};

/** Turns a thrown value into the message shown to the user. */
export type DescribeError = (error: unknown) => string;

const defaultDescribeError: DescribeError = (error) =>
  error instanceof Error ? error.message : String(error);

/**
 * Builds the service worker's request dispatcher. The `RequestHandlers` type
 * makes the compiler insist on one handler per request type. Errors thrown by
 * a handler become `{ ok: false }` responses instead of leaving the caller
 * waiting.
 */
export function createRequestHandler(
  handlers: RequestHandlers,
  describeError: DescribeError = defaultDescribeError,
) {
  async function handleRequest<T extends RequestType>(
    request: Request<T>,
    context: RequestContext,
  ): Promise<Response<T>> {
    const handler: RequestHandlers[T] = handlers[request.type];
    try {
      return { ok: true, data: await handler(request.payload, context) };
    } catch (error: unknown) {
      return { ok: false, error: describeError(error) };
    }
  }
  return (request: AnyRequest, context: RequestContext) =>
    handleRequest(request, context);
}
