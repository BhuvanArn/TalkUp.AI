import type { Response } from "express";

/**
 * Server-sent events over an Express response. Once `open()` has flushed the
 * headers, Nest's exception filters no longer apply: everything, errors
 * included, must go through `event()`.
 */
export class TaliSseWriter {
  constructor(private readonly res: Response) {}

  open(): void {
    this.res.status(200);
    this.res.setHeader("Content-Type", "text/event-stream");
    this.res.setHeader("Cache-Control", "no-cache, no-transform");
    this.res.setHeader("Connection", "keep-alive");
    // Tells nginx-style proxies not to buffer the stream.
    this.res.setHeader("X-Accel-Buffering", "no");
    this.res.flushHeaders();
  }

  event(name: string, data: unknown): void {
    this.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  /** A comment line: keeps the connection alive, ignored by SSE readers. */
  ping(): void {
    this.write(": ping\n\n");
  }

  end(): void {
    if (!this.res.writableEnded) this.res.end();
  }

  /** Writing to a connection the client closed is a no-op. */
  private write(chunk: string): void {
    if (this.res.writableEnded || this.res.destroyed) return;
    this.res.write(chunk);
  }
}
