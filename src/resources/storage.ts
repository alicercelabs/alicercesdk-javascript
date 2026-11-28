/**
 * KV, Queue, Edge DB — the three storage-shaped APIs. Each is scoped to
 * the calling client automatically (by API key/token), same as every
 * other resource.
 */

import type { BaseClient } from "../client.js";
import { apiPath } from "../client.js";
import { NotFoundError } from "../errors.js";

export interface KVListResult {
  keys: string[];
  next_cursor: number;
  total: number;
}

export class KVResource {
  constructor(private client: BaseClient) {}

  /** Paginated list of the client's key names (not values). */
  list(options: { cursor?: number; count?: number } = {}): Promise<KVListResult> {
    return this.client.request("GET", "/api/v1/kv", { query: options });
  }

  /** Reads one key's value. Throws `NotFoundError` if it doesn't exist or
   * expired. */
  async get(key: string): Promise<string> {
    const result = await this.client.request<{ key: string; value: string }>("GET", apiPath`/api/v1/kv/${key}`);
    return result.value;
  }

  /** Writes a key. `ttlSeconds: 0` (default) means no expiry. Throws
   * `StorageQuotaError` (413) once the account's 32 MB of keys plus
   * values is used up, and `ValidationError` (400) for the reserved key
   * `__keys__`, a key over 256 characters or a value over the size
   * limit. */
  async put(key: string, value: string, ttlSeconds = 0): Promise<void> {
    await this.client.request("PUT", apiPath`/api/v1/kv/${key}`, { json: { value, ttl_seconds: ttlSeconds } });
  }

  /** Removes a key. Idempotent — deleting a key that doesn't exist is not
   * an error. */
  async delete(key: string): Promise<void> {
    await this.client.request("DELETE", apiPath`/api/v1/kv/${key}`);
  }
}

export interface QueueStats {
  name: string;
  depth: number;
}

export class QueueResource {
  constructor(private client: BaseClient) {}

  /** Appends a message to the end of a FIFO queue (created on first
   * use). Throws `StorageQuotaError` (413) when the account's 64 MB,
   * summed over every queue, is used up, or when this would be a new
   * queue past the limit of 100. */
  async push(name: string, message: string): Promise<void> {
    await this.client.request("POST", apiPath`/api/v1/queue/${name}/push`, { json: { message } });
  }

  /** Pulls the oldest message. `wait` (0-5 seconds) turns this into a
   * short long-poll instead of an immediate empty check. Returns `null`
   * if the queue is empty. */
  async pull(name: string, wait = 0): Promise<string | null> {
    try {
      const result = await this.client.request<{ message: string }>("POST", apiPath`/api/v1/queue/${name}/pull`, {
        query: { wait: wait || undefined },
      });
      return result.message;
    } catch (err) {
      if (err instanceof NotFoundError) return null;
      throw err;
    }
  }

  /** Current depth of a queue. */
  stats(name: string): Promise<QueueStats> {
    return this.client.request("GET", apiPath`/api/v1/queue/${name}/stats`);
  }

  /** Removes a queue entirely. Idempotent. */
  async delete(name: string): Promise<void> {
    await this.client.request("DELETE", apiPath`/api/v1/queue/${name}`);
  }
}

export interface EdgeDBInfo {
  name: string;
  size_bytes: number;
  updated_at: string;
}

/** `columns`/`rows` are set for SELECT/PRAGMA/EXPLAIN/WITH/VALUES;
 * `rows_affected`/`last_insert_id` for everything else. */
export interface EdgeDBQueryResult {
  columns?: string[];
  rows?: unknown[][];
  /** Present (and true) only when the result hit the server's cap of
   * 1000 rows or 4 MB of cell data: `rows` holds what fit, the rest was
   * dropped. Page with `LIMIT`/`OFFSET` or a `WHERE` on the key to read
   * everything. */
  truncated?: boolean;
  rows_affected?: number;
  last_insert_id?: number;
}

/** A SQLite database per client, created on first query — see
 * https://alicercelabs.com.br/apis/edgedb. */
export class EdgeDBResource {
  constructor(private client: BaseClient) {}

  /** Every database this client has. */
  async list(): Promise<EdgeDBInfo[]> {
    const result = await this.client.request<{ databases: EdgeDBInfo[] }>("GET", "/api/v1/edgedb");
    return result.databases;
  }

  /** Runs one SQL statement. `args` are positional values for the
   * statement's `?` placeholders. Check `truncated` on large SELECTs.
   *
   * The sandbox refuses with `ValidationError` (400): ATTACH/DETACH,
   * VACUUM, anything in the `temp` schema (`CREATE TEMP ...`),
   * `load_extension`, virtual tables other than fts5/rtree/geopoly, and
   * every PRAGMA except `table_info`, `table_xinfo`, `table_list`,
   * `index_list`, `index_info`, `index_xinfo` and `foreign_key_list`. */
  query(name: string, sql: string, args: unknown[] = []): Promise<EdgeDBQueryResult> {
    return this.client.request("POST", apiPath`/api/v1/edgedb/${name}/query`, { json: { sql, args } });
  }

  /** Deletes a database file entirely. Idempotent. */
  async delete(name: string): Promise<void> {
    await this.client.request("DELETE", apiPath`/api/v1/edgedb/${name}`);
  }
}
