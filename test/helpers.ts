/**
 * A tiny real HTTP server (not a mocked fetch) that the tests point the
 * SDK at — same "test against something real" discipline the rest of
 * AlicerceLabs is built with.
 */

import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface RouteHandler {
  status: number;
  body: string | Buffer;
  contentType?: string;
  retryAfter?: number;
  headers?: Record<string, string>;
  /** Wait this long before sending anything. */
  delayMs?: number;
  /** Send the headers and part of the body, then hang. */
  stallBody?: boolean;
}

export class TestServer {
  private server: Server;
  private routes = new Map<string, RouteHandler[]>();
  /** How many requests each "METHOD /path" received. */
  hits = new Map<string, number>();
  lastRequest: { method: string; path: string; headers: Record<string, string | string[] | undefined>; body: string } | null =
    null;

  url = "";

  private constructor(server: Server) {
    this.server = server;
  }

  static async start(): Promise<TestServer> {
    return new Promise((resolve) => {
      const instance = new TestServer(
        createServer((req, res) => instance.handle(req, res))
      );
      instance.server.listen(0, "127.0.0.1", () => {
        const { port } = instance.server.address() as AddressInfo;
        instance.url = `http://127.0.0.1:${port}`;
        resolve(instance);
      });
    });
  }

  /** Registers a response for "METHOD /path". Given a list, each request
   * takes the next one and the last keeps answering. */
  route(methodAndPath: string, handler: RouteHandler | RouteHandler[]): void {
    this.routes.set(methodAndPath, Array.isArray(handler) ? [...handler] : [handler]);
  }

  private handle(req: IncomingMessage, res: import("node:http").ServerResponse): void {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const path = (req.url ?? "").split("?")[0];
      const bodyText = Buffer.concat(chunks).toString("utf8");
      this.lastRequest = { method: req.method ?? "", path: req.url ?? "", headers: req.headers, body: bodyText };

      const key = `${req.method} ${path}`;
      this.hits.set(key, (this.hits.get(key) ?? 0) + 1);
      const queue = this.routes.get(key);
      const handler = queue && (queue.length > 1 ? queue.shift() : queue[0]);
      if (!handler) {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, error: "not found" }));
        return;
      }
      const headers: Record<string, string> = { "Content-Type": handler.contentType ?? "application/json", ...handler.headers };
      if (handler.retryAfter) headers["Retry-After"] = String(handler.retryAfter);
      const send = () => {
        res.writeHead(handler.status, headers);
        if (handler.stallBody) {
          res.write(String(handler.body).slice(0, 1));
          return;
        }
        res.end(handler.body);
      };
      if (handler.delayMs) setTimeout(send, handler.delayMs);
      else send();
    });
  }

  async close(): Promise<void> {
    return new Promise((resolve) => {
      this.server.close(() => resolve());
      this.server.closeAllConnections();
    });
  }
}

export function envelope(data: unknown, requestId = "req_test"): RouteHandler {
  return { status: 200, body: JSON.stringify({ success: true, data, meta: { request_id: requestId } }) };
}

export function errorEnvelope(status: number, message: string, retryAfter?: number): RouteHandler {
  return { status, body: JSON.stringify({ success: false, error: message }), retryAfter };
}
