/**
 * Core HTTP client shared by every resource.
 *
 * Every AlicerceLabs API answers with the same envelope on success —
 * `{"success": true, "data": ..., "meta": {...}}` — except QRCode,
 * Imagem's `/transform`, Templating, and Functions' `/invoke`, which
 * answer with raw bytes (an image, a PDF, or whatever the client's own
 * function returned). `request()` handles the JSON case; `requestRaw()`
 * handles the raw-bytes case. Both throw the same typed errors on
 * failure, since errors are *always* the JSON envelope, even for
 * raw-bytes endpoints.
 */

import {
  errorForStatus,
  AlicerceLabsError,
  ConnectionError,
  TimeoutError,
  ValidationError,
} from "./errors.js";
import { VERSION } from "./version.js";

export const DEFAULT_API_BASE = "https://api.alicercelabs.com.br";
export const DEFAULT_ACCOUNT_BASE = "https://app.alicercelabs.com.br";

export interface ClientOptions {
  /** Your API key (`alk_...`, created in the panel). Optional for the
   * pure lookup APIs, which also answer without a key on a smaller
   * quota. A JWT from `auth.register()`/`login()` works here too, but it
   * expires; an API key doesn't. */
  apiKey?: string;
  /** Override the product API host — defaults to
   * `https://api.alicercelabs.com.br`. Only needed for local development
   * against a self-hosted instance. */
  apiBase?: string;
  /** Override the panel/account API host — defaults to
   * `https://app.alicercelabs.com.br`. */
  accountBase?: string;
  /** Request timeout in milliseconds, applied to every attempt and
   * covering the response body, not just the headers. Defaults to
   * 30000. */
  timeoutMs?: number;
  /** How many times a failed call is retried. Defaults to 2; 0 turns
   * retries off. Only connection errors and 502/503/504 on GET, HEAD, PUT
   * and DELETE are retried, plus 429 on any method (the server rejected
   * it before doing anything). */
  maxRetries?: number;
  /** Longest single wait between retries, in milliseconds. A 429 or 503
   * whose `Retry-After` asks for more than this is not retried: the error
   * is thrown right away with `retryAfter` set. Defaults to 5000. */
  maxRetryDelayMs?: number;
  /** Appended to the User-Agent the SDK sends from Node.js, e.g.
   * `"minha-app/1.2"`. Browsers don't let scripts set the User-Agent, so
   * this has no effect there. */
  appInfo?: string;
  /** Override the fetch implementation — mainly for tests. Defaults to
   * the global `fetch`. */
  fetch?: typeof fetch;
}

/** What a raw-bytes endpoint (QRCode, Imagem transform, Templating,
 * Functions invoke) returns. `statusCode` and `headers` matter mainly for
 * Functions' `invoke` — its status/headers are whatever the client's own
 * function set, not a fixed content type like the others. */
export class BinaryResponse {
  constructor(
    public readonly content: Uint8Array,
    public readonly contentType: string,
    public readonly statusCode: number,
    public readonly headers: Headers
  ) {}

  /** The body decoded as UTF-8 text. */
  text(): string {
    return new TextDecoder().decode(this.content);
  }

  /** Writes the bytes to a file — the common thing you want to do with a
   * generated image or PDF. Node.js only. */
  async save(filePath: string): Promise<void> {
    const { writeFile } = await import("node:fs/promises");
    await writeFile(filePath, this.content);
  }
}

interface Envelope<T> {
  success: boolean;
  data?: T;
  error?: string;
  meta?: { elapsed_ms?: number; request_id?: string };
}

export interface RequestOptions {
  base?: string;
  query?: Record<string, string | number | boolean | undefined | null>;
  json?: unknown;
  body?: Uint8Array | string;
  headers?: Record<string, string>;
}

/** Encodes one path parameter. Refuses values that would change which
 * route the request hits instead of just naming a resource: empty, `.`,
 * `..`, or anything with `/` (the server decodes `%2F` back to `/`). */
export function encodePathSegment(value: string | number): string {
  const s = String(value);
  if (s === "" || s === "." || s === ".." || s.includes("/")) {
    throw new ValidationError(`invalid path parameter: ${JSON.stringify(s)}`);
  }
  return encodeURIComponent(s);
}

/** Tagged template for API paths: every interpolated value goes through
 * `encodePathSegment`, so `apiPath\`/api/v1/kv/${key}\`` is always one
 * segment no matter what `key` holds. */
export function apiPath(strings: TemplateStringsArray, ...values: (string | number)[]): string {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) {
    out += encodePathSegment(values[i]) + strings[i + 1];
  }
  return out;
}

const IDEMPOTENT_METHODS = new Set(["GET", "HEAD", "PUT", "DELETE", "OPTIONS"]);
const RETRYABLE_STATUS = new Set([502, 503, 504]);
const RETRY_BASE_DELAY_MS = 500;

/** `Retry-After` is either delta-seconds or an HTTP date. */
export function parseRetryAfter(header: string | null, now = Date.now()): number | undefined {
  if (header === null) return undefined;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) return parseInt(trimmed, 10);
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, Math.ceil((date - now) / 1000));
}

function nodeUserAgent(appInfo?: string): string | undefined {
  const g = globalThis as { process?: { versions?: { node?: string }; version?: string; platform?: string; arch?: string }; window?: unknown };
  const proc = g.process;
  if (!proc?.versions?.node || g.window !== undefined) return undefined;
  const ua = `alicercelabs-js/${VERSION} (node ${proc.version}; ${proc.platform}/${proc.arch})`;
  return appInfo ? `${ua} ${appInfo}` : ua;
}

function base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class BaseClient {
  #apiKey?: string;
  apiBase: string;
  accountBase: string;
  timeoutMs: number;
  maxRetries: number;
  maxRetryDelayMs: number;
  private userAgent?: string;
  private fetchImpl: typeof fetch;

  constructor(options: ClientOptions | string = {}) {
    const opts: ClientOptions = typeof options === "string" ? { apiKey: options } : options;
    this.#apiKey = opts.apiKey;
    this.apiBase = (opts.apiBase ?? DEFAULT_API_BASE).replace(/\/$/, "");
    this.accountBase = (opts.accountBase ?? DEFAULT_ACCOUNT_BASE).replace(/\/$/, "");
    this.timeoutMs = opts.timeoutMs ?? 30000;
    this.maxRetries = Math.max(0, opts.maxRetries ?? 2);
    this.maxRetryDelayMs = opts.maxRetryDelayMs ?? 5000;
    this.userAgent = nodeUserAgent(opts.appInfo);
    this.fetchImpl = opts.fetch ?? ((input, init) => fetch(input, init));
  }

  /** Kept in a private field so `console.log(client)` doesn't print it. */
  get apiKey(): string | undefined {
    return this.#apiKey;
  }

  set apiKey(value: string | undefined) {
    this.#apiKey = value;
  }

  private buildURL(base: string, path: string, query?: RequestOptions["query"]): string {
    const url = new URL(base + path);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value === undefined || value === null || value === false) continue;
        url.searchParams.set(key, String(value));
      }
    }
    return url.toString();
  }

  private async errorFromResponse(resp: Response): Promise<AlicerceLabsError> {
    let message = `unexpected response (status ${resp.status})`;
    let requestId: string | undefined;
    const text = await resp.text();
    try {
      const env = JSON.parse(text) as Envelope<unknown>;
      if (env?.error) message = env.error;
      requestId = env?.meta?.request_id;
    } catch {
      // body wasn't JSON — keep the generic message
    }
    requestId ??= resp.headers.get("X-Request-ID") ?? undefined;
    const retryAfter = parseRetryAfter(resp.headers.get("Retry-After"));
    return errorForStatus(resp.status, message, { requestId, retryAfter });
  }

  /** How long to wait before the next attempt, or null to give up. */
  private retryDelay(err: AlicerceLabsError, attempt: number, idempotent: boolean): number | null {
    if (attempt >= this.maxRetries) return null;
    const status = err.statusCode;
    let retryable: boolean;
    if (status === 429) retryable = true;
    else if (status !== undefined) retryable = idempotent && RETRYABLE_STATUS.has(status);
    else retryable = idempotent && err instanceof ConnectionError;
    if (!retryable) return null;

    if (err.retryAfter !== undefined) {
      const wait = err.retryAfter * 1000;
      return wait <= this.maxRetryDelayMs ? wait : null;
    }
    const ceiling = Math.min(this.maxRetryDelayMs, RETRY_BASE_DELAY_MS * 2 ** attempt);
    return ceiling / 2 + Math.random() * (ceiling / 2);
  }

  /** One logical call: builds the request, retries per the policy above,
   * and hands a successful response to `read`, still under the timeout. */
  private async perform<T>(
    method: string,
    base: string,
    path: string,
    opts: RequestOptions,
    authorization: string | undefined,
    read: (resp: Response) => Promise<T>
  ): Promise<T> {
    const url = this.buildURL(base, path, opts.query);
    const headers: Record<string, string> = { ...opts.headers };
    if (this.userAgent) headers["User-Agent"] = this.userAgent;
    if (authorization) headers["Authorization"] = authorization;

    let body: BodyInit | undefined;
    if (opts.json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.json);
    } else if (opts.body !== undefined) {
      // Cast needed because TS 5.7+'s generic Uint8Array<ArrayBufferLike>
      // doesn't structurally match lib.dom.d.ts's BodyInit in every
      // typescript/@types/node combination — a type-checker quirk, not a
      // real runtime issue: fetch has always accepted a Uint8Array body.
      body = opts.body as BodyInit;
    }

    const idempotent = IDEMPOTENT_METHODS.has(method.toUpperCase());
    const doFetch = this.fetchImpl;
    for (let attempt = 0; ; attempt++) {
      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, this.timeoutMs);

      let failure: AlicerceLabsError;
      try {
        const resp = await doFetch(url, { method, headers, body, signal: controller.signal });
        if (resp.ok) return await read(resp);
        failure = await this.errorFromResponse(resp);
      } catch (err) {
        if (timedOut) {
          failure = new TimeoutError(`request timed out after ${this.timeoutMs}ms: ${method} ${path}`, { cause: err });
        } else if (err instanceof AlicerceLabsError) {
          failure = err;
        } else {
          const detail = err instanceof Error ? err.message : String(err);
          failure = new ConnectionError(`request failed: ${method} ${path}: ${detail}`, { cause: err });
        }
      } finally {
        clearTimeout(timer);
      }

      const delay = this.retryDelay(failure, attempt, idempotent);
      if (delay === null) throw failure;
      await sleep(delay);
    }
  }

  private bearer(): string | undefined {
    return this.#apiKey ? `Bearer ${this.#apiKey}` : undefined;
  }

  /** Calls a JSON-envelope endpoint and returns `data` already unwrapped
   * from `{"success": true, "data": ...}`. */
  request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
    return this.perform(method, opts.base ?? this.apiBase, path, opts, this.bearer(), readEnvelope<T>);
  }

  /** Calls one of the raw-bytes endpoints. Errors from these still come
   * back as the normal JSON envelope, so error handling is unchanged —
   * only the success path is bytes instead of JSON. */
  requestRaw(method: string, path: string, opts: RequestOptions = {}): Promise<BinaryResponse> {
    return this.perform(method, opts.base ?? this.apiBase, path, opts, this.bearer(), async (resp) => {
      const buffer = new Uint8Array(await resp.arrayBuffer());
      return new BinaryResponse(buffer, resp.headers.get("Content-Type") ?? "application/octet-stream", resp.status, resp.headers);
    });
  }

  /** Used only by Auth.login, which authenticates via HTTP Basic Auth
   * instead of the Bearer header every other endpoint uses. */
  requestBasicAuth<T>(method: string, path: string, username: string, password: string): Promise<T> {
    const basic = `Basic ${base64(`${username}:${password}`)}`;
    return this.perform(method, this.apiBase, path, {}, basic, readEnvelope<T>);
  }
}

async function readEnvelope<T>(resp: Response): Promise<T> {
  const text = await resp.text();
  if (!text) return undefined as T;
  let env: Envelope<T>;
  try {
    env = JSON.parse(text) as Envelope<T>;
  } catch (err) {
    throw new AlicerceLabsError(`response is not valid JSON (status ${resp.status})`, {
      statusCode: resp.status,
      requestId: resp.headers.get("X-Request-ID") ?? undefined,
      cause: err,
    });
  }
  return env.data as T;
}
