import { EventEmitter } from "events";

import type { Response } from "express";

/**
 * Stand-in for the Express response of a server-sent-events route: records
 * the status, the headers and what was written, and can play a client that
 * drops the connection.
 */
export class FakeSseResponse extends EventEmitter {
  statusCode: number | null = null;
  headers: Record<string, string> = {};
  headersFlushed = false;
  chunks: string[] = [];
  writableEnded = false;
  destroyed = false;

  status(code: number): this {
    this.statusCode = code;
    return this;
  }

  setHeader(name: string, value: string): this {
    this.headers[name] = value;
    return this;
  }

  flushHeaders(): void {
    this.headersFlushed = true;
  }

  write(chunk: string): boolean {
    this.chunks.push(chunk);
    return true;
  }

  end(): this {
    this.writableEnded = true;
    this.emit("close");
    return this;
  }

  /** The client aborts the request: the socket closes before `end()`. */
  clientCloses(): void {
    this.destroyed = true;
    this.emit("close");
  }

  /** The events written so far, comments left out. */
  events(): { event: string; data: any }[] {
    return this.chunks
      .filter((chunk) => chunk.startsWith("event: "))
      .map((chunk) => {
        const [eventLine, dataLine] = chunk.trimEnd().split("\n");
        return {
          event: eventLine.slice("event: ".length),
          data: JSON.parse(dataLine.slice("data: ".length)),
        };
      });
  }

  asResponse(): Response {
    return this as unknown as Response;
  }
}
