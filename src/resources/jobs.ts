/**
 * Cron and UpTime — the two APIs backed by a long-running daemon the
 * client can start/stop/check the status of, in addition to the usual
 * CRUD.
 */

import type { BaseClient } from "../client.js";
import { apiPath } from "../client.js";

/** The only kind of cron job the API accepts: a WASM function the same
 * account already published with `functions.deploy()`. The old Docker
 * kinds (`"image"`, `"git"`) are refused with 400. */
export type CronImageType = "function";

/** What `cron.create()`/`update()` take. See
 * https://alicercelabs.com.br/apis/cron for the full reference. */
export interface CronJobInput {
  name: string;
  /** Standard 5-field cron expression, e.g. `"0 9 * * 1-5"`. */
  schedule: string;
  /** Name of a function you already published with
   * `functions.deploy(name, wasm)`. The job fails validation (400) if it
   * doesn't exist. */
  image_source: string;
  /** Defaults to `"function"`, filled in by the SDK when omitted. */
  image_type?: CronImageType;
  description?: string;
  /** Passed to the function as its arguments (`os.Args[1:]` in Go),
   * split on spaces. */
  command?: string;
  /** Exposed to the function as WASI environment variables. */
  env_vars?: Record<string, string>;
  /** Accepted for compatibility and ignored by the WASM runtime. */
  cpu_limit?: string;
  /** Memory ceiling such as `"64m"` (the default). At most `"256m"`. */
  memory_limit?: string;
  /** Default 60, at most 900 (15 minutes). */
  timeout_sec?: number;
  /** `"skip"` drops runs missed while the worker was down; `"run_once"`
   * runs once when it comes back. */
  missed_runs?: "skip" | "run_once";
  /** When false, a run is skipped if the previous one is still going. */
  allow_concurrent?: boolean;
}

/** A job as the API returns it. */
export interface CronJob extends Required<Pick<CronJobInput, "name" | "schedule" | "image_source">> {
  id: string;
  image_type: string;
  description: string;
  command: string;
  env_vars: Record<string, string> | null;
  cpu_limit: string;
  memory_limit: string;
  timeout_sec: number;
  missed_runs: string;
  allow_concurrent: boolean;
  active: boolean;
  last_run_at: string | null;
  next_run_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Server-side pagination for list endpoints: `limit` 1-200 (default 50),
 * `offset` from 0. */
export interface PageOptions {
  limit?: number;
  offset?: number;
}

/** Walks every page of a limit/offset list until a short page comes
 * back. The server doesn't send a total, so that's the end marker. */
async function* paginate<T>(fetchPage: (page: PageOptions) => Promise<T[]>, pageSize: number): AsyncGenerator<T> {
  const limit = Math.min(200, Math.max(1, Math.floor(pageSize)));
  for (let offset = 0; ; offset += limit) {
    const page = (await fetchPage({ limit, offset })) ?? [];
    yield* page;
    if (page.length < limit) return;
  }
}

function withDefaultType(job: CronJobInput): CronJobInput {
  return { ...job, image_type: job.image_type ?? "function" };
}

export class CronResource {
  constructor(private client: BaseClient) {}

  /** Schedules a published function. Publish it first:
   *
   *   await client.functions.deploy("relatorio", wasm);
   *   await client.cron.create({ name: "relatório diário", schedule: "0 9 * * 1-5", image_source: "relatorio" });
   *
   * At most 20 active jobs per account. */
  create(job: CronJobInput): Promise<CronJob> {
    return this.client.request("POST", "/api/v1/cron/jobs", { json: withDefaultType(job) });
  }

  /** One page of jobs (50 by default, up to 200). Use `iterate()` to
   * walk all of them. */
  list(options: PageOptions = {}): Promise<CronJob[]> {
    return this.client.request("GET", "/api/v1/cron/jobs", { query: { ...options } });
  }

  /** Every job, fetching pages of `pageSize` as it goes:
   * `for await (const job of client.cron.iterate()) { ... }`. */
  iterate(pageSize = 200): AsyncGenerator<CronJob> {
    return paginate((page) => this.list(page), pageSize);
  }

  get(id: string): Promise<CronJob> {
    return this.client.request("GET", apiPath`/api/v1/cron/jobs/${id}`);
  }

  /** PUT semantics: this replaces the whole job, not a partial patch —
   * pass every field create() requires, not just the one changing. */
  update(id: string, job: CronJobInput): Promise<CronJob> {
    return this.client.request("PUT", apiPath`/api/v1/cron/jobs/${id}`, { json: withDefaultType(job) });
  }

  async delete(id: string): Promise<void> {
    await this.client.request("DELETE", apiPath`/api/v1/cron/jobs/${id}`);
  }

  /** Runs a job right now, outside its schedule. */
  async trigger(id: string): Promise<void> {
    await this.client.request("POST", apiPath`/api/v1/cron/jobs/${id}/trigger`);
  }

  workerStatus(): Promise<Record<string, unknown>> {
    return this.client.request("GET", "/api/v1/cron/worker/status");
  }

  /** Admin only: any other account gets `ForbiddenError`. */
  async workerStart(): Promise<void> {
    await this.client.request("POST", "/api/v1/cron/worker/start");
  }

  /** Admin only: any other account gets `ForbiddenError`. */
  async workerStop(): Promise<void> {
    await this.client.request("POST", "/api/v1/cron/worker/stop");
  }
}

export type UpTimeMonitor = Record<string, unknown>;

export class UpTimeResource {
  constructor(private client: BaseClient) {}

  /** fields can include method, expected_status, interval_sec,
   * timeout_sec. */
  create(url: string, fields: UpTimeMonitor = {}): Promise<UpTimeMonitor> {
    return this.client.request("POST", "/api/v1/uptime/monitors", { json: { url, ...fields } });
  }

  /** One page of monitors (50 by default, up to 200). Use `iterate()` to
   * walk all of them. */
  list(options: PageOptions = {}): Promise<UpTimeMonitor[]> {
    return this.client.request("GET", "/api/v1/uptime/monitors", { query: { ...options } });
  }

  /** Every monitor, fetching pages of `pageSize` as it goes. */
  iterate(pageSize = 200): AsyncGenerator<UpTimeMonitor> {
    return paginate((page) => this.list(page), pageSize);
  }

  get(id: string): Promise<UpTimeMonitor> {
    return this.client.request("GET", apiPath`/api/v1/uptime/monitors/${id}`);
  }

  /** PUT semantics, same deal as CronResource.update: whole-resource
   * replace, not a partial patch. */
  update(id: string, fields: UpTimeMonitor): Promise<UpTimeMonitor> {
    return this.client.request("PUT", apiPath`/api/v1/uptime/monitors/${id}`, { json: fields });
  }

  async delete(id: string): Promise<void> {
    await this.client.request("DELETE", apiPath`/api/v1/uptime/monitors/${id}`);
  }

  /** Check history for one monitor, newest first. `limit` (default 50, up
   * to 200) is the only paging the server supports here: there's no
   * offset, so older checks past the limit aren't reachable. */
  checks(id: string, options: { limit?: number } = {}): Promise<Record<string, unknown>[]> {
    return this.client.request("GET", apiPath`/api/v1/uptime/monitors/${id}/checks`, { query: { ...options } });
  }

  workerStatus(): Promise<Record<string, unknown>> {
    return this.client.request("GET", "/api/v1/uptime/worker/status");
  }

  /** Admin only: any other account gets `ForbiddenError`. */
  async workerStart(): Promise<void> {
    await this.client.request("POST", "/api/v1/uptime/worker/start");
  }

  /** Admin only: any other account gets `ForbiddenError`. */
  async workerStop(): Promise<void> {
    await this.client.request("POST", "/api/v1/uptime/worker/stop");
  }
}
