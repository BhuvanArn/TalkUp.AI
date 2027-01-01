import { TaliLlmEvent, TaliLlmService } from "./tali-llm.service";

/*
 * The real SDK on prepared event streams: what the other specs mock. The
 * pieces are those the real providers send.
 */
describe("TaliLlmService, on the wire", () => {
  const env = { ...process.env };
  const fetchMock = jest.spyOn(globalThis, "fetch");
  const service = new TaliLlmService();

  const answer = (...pieces: (object | string)[]) =>
    fetchMock.mockResolvedValue(
      new Response(
        pieces
          .map((piece) =>
            typeof piece === "string"
              ? piece
              : `data: ${JSON.stringify(piece)}\n\n`,
          )
          .join(""),
        { headers: { "content-type": "text/event-stream" } },
      ),
    );

  const collect = async () => {
    const events: TaliLlmEvent[] = [];
    for await (const event of service.stream(
      [{ role: "user", content: "Hi" }],
      new AbortController().signal,
    )) {
      events.push(event);
    }
    return events;
  };

  beforeEach(() => {
    fetchMock.mockReset();
    process.env.GROQ_API_KEY = "groq-key";
    delete process.env.MISTRAL_API_KEY;
  });
  afterEach(() => {
    process.env = { ...env };
  });
  afterAll(() => fetchMock.mockRestore());

  const sentTo = () => {
    const [url, init] = fetchMock.mock.calls[0];
    return [String(url), new Headers(init?.headers).get("authorization")];
  };

  it("reads Mistral: reasoning left out, calls made at once, usage", async () => {
    process.env.MISTRAL_API_KEY = "mistral-key";
    const call = (index: number, id: string, name: string, args: string) => ({
      index,
      id,
      type: "function",
      function: { name, arguments: args },
    });
    const calls = [
      call(0, "Lciso2F3k", "get_profile_cv", "{}"),
      call(1, "mdYIXOybl", "get_note", '{"noteId": "n1"}'),
      call(2, "NH0yp2ohn", "get_note", '{"noteId": "n2"}'),
    ];
    const thinking = {
      type: "thinking",
      thinking: [{ type: "text", text: "hmm" }],
    };
    answer(
      { choices: [{ delta: { role: "assistant", content: "" } }] },
      { choices: [{ delta: { content: [thinking] } }] },
      {
        choices: [
          { delta: { content: [thinking, { type: "text", text: "I look" }] } },
        ],
      },
      {
        choices: [
          { delta: { tool_calls: calls }, finish_reason: "tool_calls" },
        ],
        usage: { prompt_tokens: 128, completion_tokens: 114 },
      },
      "data: [DONE]\n\n",
    );

    expect(await collect()).toEqual([
      { text: "I look" },
      { usage: { in: 128, out: 114 } },
      { toolCalls: calls.map(({ index: _index, ...rest }) => rest) },
    ]);
    expect(sentTo()).toEqual([
      "https://api.eu.mistral.ai/v1/chat/completions",
      "Bearer mistral-key",
    ]);
  });

  it("reads Groq: its own usage field, its own address and key", async () => {
    answer(
      { choices: [{ delta: { reasoning: "hmm", content: "Hello" } }] },
      {
        choices: [{ delta: {}, finish_reason: "stop" }],
        x_groq: { usage: { prompt_tokens: 12, completion_tokens: 3 } },
      },
      "data: [DONE]\n\n",
    );

    expect(await collect()).toEqual([
      { text: "Hello" },
      { usage: { in: 12, out: 3 } },
    ]);
    expect(sentTo()).toEqual([
      "https://api.groq.com/openai/v1/chat/completions",
      "Bearer groq-key",
    ]);
  });

  it("fails on an error sent in the stream", async () => {
    answer({ error: { code: "tool_use_failed", message: "refused" } });

    await expect(collect()).rejects.toMatchObject({ code: "tool_use_failed" });
  });
});
