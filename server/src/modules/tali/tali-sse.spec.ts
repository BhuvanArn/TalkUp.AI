import { FakeSseResponse } from "@src/test/utils/fake-sse-response";

import { TaliSseWriter } from "./tali-sse";

describe("TaliSseWriter", () => {
  let res: FakeSseResponse;
  let sse: TaliSseWriter;

  beforeEach(() => {
    res = new FakeSseResponse();
    sse = new TaliSseWriter(res.asResponse());
  });

  it("opens an event stream that proxies must not buffer, and flushes it", () => {
    sse.open();

    expect(res.statusCode).toBe(200);
    expect(res.headers).toEqual({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    expect(res.headersFlushed).toBe(true);
  });

  it("writes an event as a name and one line of JSON", () => {
    sse.event("text.delta", { text: "line one\nline two" });

    expect(res.chunks).toEqual([
      'event: text.delta\ndata: {"text":"line one\\nline two"}\n\n',
    ]);
  });

  it("pings with a comment", () => {
    sse.ping();

    expect(res.chunks).toEqual([": ping\n\n"]);
  });

  it("ends the response once", () => {
    const end = jest.spyOn(res, "end");

    sse.end();
    sse.end();

    expect(end).toHaveBeenCalledTimes(1);
  });

  it("writes nothing once the response has ended", () => {
    sse.end();
    sse.event("text.delta", { text: "late" });

    expect(res.chunks).toEqual([]);
  });

  it("writes nothing once the client has gone", () => {
    res.clientCloses();
    sse.event("text.delta", { text: "late" });
    sse.ping();

    expect(res.chunks).toEqual([]);
  });
});
