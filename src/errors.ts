/**
 * Errors raised by the AlicerceLabs client.
 *
 * Every non-2xx response from the API throws an `AlicerceLabsError` (or one
 * of its subclasses below, chosen by HTTP status). The message always
 * comes from the API's own JSON envelope (`{"success": false, "error":
 * "..."}`) — even the endpoints whose success response is raw bytes
 * (QRCode, Imagem's transform, Templating, Functions' invoke) still report
 * errors this way.
 *
 * Failures that never got an HTTP response (DNS, refused connection,
 * timeout) throw `ConnectionError` or `TimeoutError`, which also extend
 * `AlicerceLabsError`, so a single `instanceof AlicerceLabsError` check
 * covers everything the SDK can throw for a call.
 */

export interface ErrorOptions {
  statusCode?: number;
  requestId?: string;
  /** Seconds the server asked the caller to wait, from the `Retry-After`
   * header. Set on 429 and 503 when the server sent one. */
  retryAfter?: number;
  cause?: unknown;
}

export class AlicerceLabsError extends Error {
  readonly statusCode?: number;
  readonly requestId?: string;
  readonly retryAfter?: number;

  constructor(message: string, options: ErrorOptions = {}) {
    super(message);
    this.name = "AlicerceLabsError";
    this.statusCode = options.statusCode;
    this.requestId = options.requestId;
    this.retryAfter = options.retryAfter;
    if (options.cause !== undefined) {
      Object.defineProperty(this, "cause", { value: options.cause, enumerable: false, configurable: true, writable: true });
    }
  }
}

/** 400: the request itself was rejected: bad params, bad body, or an
 * operation the API refuses (an EdgeDB PRAGMA outside the allowlist, a
 * reserved KV key, an image above 40 megapixels, a Docker cron job). Also
 * thrown client-side, without `statusCode`, for a path parameter the SDK
 * refuses to send (empty, `.`, `..` or containing `/`). */
export class ValidationError extends AlicerceLabsError {
  constructor(message: string, options: ErrorOptions = {}) {
    super(message, options);
    this.name = "ValidationError";
  }
}

export class AuthenticationError extends AlicerceLabsError {
  constructor(message: string, options: ErrorOptions = {}) {
    super(message, options);
    this.name = "AuthenticationError";
  }
}

/** 403: authenticated, but not allowed. The usual case is a worker
 * start/stop call, which only admins can make. */
export class ForbiddenError extends AlicerceLabsError {
  constructor(message: string, options: ErrorOptions = {}) {
    super(message, options);
    this.name = "ForbiddenError";
  }
}

export class NotFoundError extends AlicerceLabsError {
  constructor(message: string, options: ErrorOptions = {}) {
    super(message, options);
    this.name = "NotFoundError";
  }
}

/** 413: the account's storage quota is used up (KV: 32 MB, Queue: 64 MB
 * summed over every queue), or Queue's limit of 100 queues per account
 * was hit while creating a new one. Retrying won't help: free space
 * first (delete keys, drain or delete queues). */
export class StorageQuotaError extends AlicerceLabsError {
  constructor(message: string, options: ErrorOptions = {}) {
    super(message, options);
    this.name = "StorageQuotaError";
  }
}

/** 429 — quota exceeded. `retryAfter` is seconds, from the `Retry-After`
 * response header, when the server sent one. */
export class RateLimitError extends AlicerceLabsError {
  constructor(message: string, options: ErrorOptions = {}) {
    super(message, options);
    this.name = "RateLimitError";
  }
}

/** 503 — an optional dependency for this endpoint isn't configured, or is
 * temporarily down. Not every AlicerceLabs deployment enables every API;
 * this is how you find out one is off. The expensive routes (Imagem,
 * Functions, EdgeDB query, Cron create/update/trigger and a few more) also
 * answer 503 with `Retry-After` when the rate limiter's backend is down;
 * `retryAfter` carries that value. */
export class ServiceUnavailableError extends AlicerceLabsError {
  constructor(message: string, options: ErrorOptions = {}) {
    super(message, options);
    this.name = "ServiceUnavailableError";
  }
}

export class ServerError extends AlicerceLabsError {
  constructor(message: string, options: ErrorOptions = {}) {
    super(message, options);
    this.name = "ServerError";
  }
}

/** The request never got an HTTP response: DNS failure, refused or reset
 * connection, TLS error. `cause` holds the original error from `fetch`. */
export class ConnectionError extends AlicerceLabsError {
  constructor(message: string, options: ErrorOptions = {}) {
    super(message, options);
    this.name = "ConnectionError";
  }
}

/** The call took longer than `timeoutMs`, counting the response body, not
 * just the headers. */
export class TimeoutError extends AlicerceLabsError {
  constructor(message: string, options: ErrorOptions = {}) {
    super(message, options);
    this.name = "TimeoutError";
  }
}

export function errorForStatus(
  statusCode: number,
  message: string,
  options: { requestId?: string; retryAfter?: number } = {}
): AlicerceLabsError {
  const opts = { statusCode, requestId: options.requestId };
  switch (statusCode) {
    case 400:
      return new ValidationError(message, opts);
    case 401:
      return new AuthenticationError(message, opts);
    case 403:
      return new ForbiddenError(message, opts);
    case 404:
      return new NotFoundError(message, opts);
    case 413:
      return new StorageQuotaError(message, opts);
    case 429:
      return new RateLimitError(message, { ...opts, retryAfter: options.retryAfter });
    case 503:
      return new ServiceUnavailableError(message, { ...opts, retryAfter: options.retryAfter });
    default:
      return statusCode >= 500 ? new ServerError(message, opts) : new AlicerceLabsError(message, opts);
  }
}
