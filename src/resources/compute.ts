/**
 * Functions — upload a WASM binary, invoke it over HTTP or schedule it
 * with `client.cron`. See
 * https://alicercelabs.com.br/apis/functions for the sandbox's exact
 * guarantees (no network, no filesystem, bounded memory/time) and the
 * stdin/stdout JSON envelope a function itself needs to speak.
 */

import type { BaseClient } from "../client.js";
import { BinaryResponse, apiPath } from "../client.js";

export interface FunctionInfo {
  name: string;
  size_bytes: number;
  created_at: string;
  updated_at: string;
}

export class FunctionsResource {
  constructor(private client: BaseClient) {}

  async list(): Promise<FunctionInfo[]> {
    const result = await this.client.request<{ functions: FunctionInfo[] }>("GET", "/api/v1/functions");
    return result.functions;
  }

  get(name: string): Promise<FunctionInfo> {
    return this.client.request("GET", apiPath`/api/v1/functions/${name}`);
  }

  /** Uploads a compiled WASM binary — any language that compiles to WASI
   * works, including plain Go (`GOOS=wasip1 GOARCH=wasm go build`). */
  deploy(name: string, wasm: Uint8Array): Promise<FunctionInfo> {
    return this.client.request("PUT", apiPath`/api/v1/functions/${name}`, { body: wasm });
  }

  async delete(name: string): Promise<void> {
    await this.client.request("DELETE", apiPath`/api/v1/functions/${name}`);
  }

  /** Runs a deployed function. The response is exactly what the function
   * itself produced (status, headers, body) — not the usual envelope,
   * since it's the client's own code's output, not ours. A function that
   * writes more than 1 MB to stdout is aborted and the call throws
   * `ServerError` (500). */
  invoke(name: string, body: Uint8Array | string = ""): Promise<BinaryResponse> {
    return this.client.requestRaw("POST", apiPath`/api/v1/functions/${name}/invoke`, { body });
  }
}
