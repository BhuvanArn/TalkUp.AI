import { getLlmClient } from "@common/utils/llm";

import {
  describeProviderError,
  isMalformedToolCall,
  TaliLlmMessage,
  TaliLlmService,
} from "./tali-llm.service";

const mockCreate = jest.fn();

jest.mock("openai", () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    chat: { completions: { create: mockCreate } },
  })),
}));

async function* chunks(...items: unknown[]) {
  for (const item of items) yield item;
}

const collect = async (
  service: TaliLlmService,
  signal?: AbortSignal,
  messages: TaliLlmMessage[] = [{ role: "user", content: "Hi" }],
) => {
  const events = [];
  for await (const event of service.stream(
    messages,
    signal ?? new AbortController().signal,
  )) {
    events.push(event);
  }
  return events;
};

describe("TaliLlmService", () => {
  const origKey = process.env.GROQ_API_KEY;
  const origModel = process.env.GROQ_MODEL;
  let service: TaliLlmService;

  beforeEach(() => {
    mockCreate.mockReset();
    process.env.GROQ_API_KEY = "test-key";
    delete process.env.GROQ_MODEL;
    service = new TaliLlmService();
  });

  afterEach(() => {
    if (origKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = origKey;
    if (origModel === undefined) delete process.env.GROQ_MODEL;
    else process.env.GROQ_MODEL = origModel;
  });

  it("is available only with an API key", () => {
    expect(service.isAvailable()).toBe(true);
    delete process.env.GROQ_API_KEY;
    expect(service.isAvailable()).toBe(false);
  });

  it("calls the model through the server's shared client", async () => {
    mockCreate.mockResolvedValue(chunks());

    await collect(service);
    await collect(service);

    expect(mockCreate).toHaveBeenCalledTimes(2);
    expect(getLlmClient().chat.completions.create).toBe(mockCreate);
  });

  it("asks for a stream, capped at 4 096 tokens, with low reasoning effort, a 60 s timeout and one retry", async () => {
    mockCreate.mockResolvedValue(chunks());
    const controller = new AbortController();

    await collect(service, controller.signal);

    const [body, options] = mockCreate.mock.calls[0];
    expect(body).toMatchObject({
      model: "openai/gpt-oss-120b",
      messages: [{ role: "user", content: "Hi" }],
      stream: true,
      max_completion_tokens: 4096,
      reasoning_effort: "low",
    });
    expect(options).toEqual({
      signal: controller.signal,
      timeout: 60000,
      maxRetries: 1,
    });
  });

  it("leaves reasoning_effort out for a model that would reject it", async () => {
    process.env.GROQ_MODEL = "llama-3.3-70b-versatile";
    mockCreate.mockResolvedValue(chunks());

    await collect(service);

    expect(mockCreate.mock.calls[0][0]).not.toHaveProperty("reasoning_effort");
    expect(service.model()).toBe("llama-3.3-70b-versatile");
  });

  it("yields the text and the usage of the last chunk, never the reasoning", async () => {
    mockCreate.mockResolvedValue(
      chunks(
        { choices: [{ delta: { reasoning: "private thoughts" } }] },
        { choices: [{ delta: { content: "Hello", reasoning: "more" } }] },
        { choices: [{ delta: { content: "" } }] },
        { choices: [] },
        {},
        { choices: [{ delta: { content: " there" } }] },
        {
          choices: [{ delta: {} }],
          x_groq: { usage: { prompt_tokens: 120, completion_tokens: 7 } },
        },
      ),
    );

    const events = await collect(service);

    expect(events).toEqual([
      { text: "Hello" },
      { text: " there" },
      { usage: { in: 120, out: 7 } },
    ]);
    expect(JSON.stringify(events)).not.toContain("private");
  });

  it("offers no tools unless it is given some", async () => {
    mockCreate.mockResolvedValue(chunks());

    await collect(service);

    expect(mockCreate.mock.calls[0][0]).not.toHaveProperty("tools");
    expect(mockCreate.mock.calls[0][0]).not.toHaveProperty("tool_choice");
  });

  it("offers the tools it is given, the model choosing", async () => {
    mockCreate.mockResolvedValue(chunks());
    const tools = [
      {
        type: "function" as const,
        function: {
          name: "get_profile_cv" as any,
          description: "Read the CV.",
          parameters: { type: "object", properties: {} },
        },
      },
    ];

    for await (const _ of service.stream(
      [{ role: "user", content: "Hi" }],
      new AbortController().signal,
      tools,
    )) {
      // drained
    }

    expect(mockCreate.mock.calls[0][0]).toMatchObject({
      tools,
      tool_choice: "auto",
      stream: true,
    });
  });

  it("puts the streamed pieces of tool calls together and yields them once, at the end", async () => {
    mockCreate.mockResolvedValue(
      chunks(
        { choices: [{ delta: { content: "Let me look." } }] },
        {
          choices: [
            {
              delta: {
                tool_calls: [
                  {
                    index: 1,
                    id: "call-b",
                    function: { name: "get_note", arguments: '{"noteId":' },
                  },
                  {
                    index: 0,
                    id: "call-a",
                    function: { name: "get_profile_cv", arguments: "" },
                  },
                ],
              },
            },
          ],
        },
        {
          choices: [
            {
              delta: {
                tool_calls: [
                  { index: 1, function: { arguments: '"n1"}' } },
                  { index: 2, function: { name: "list_agenda" } },
                ],
              },
            },
          ],
        },
        {
          choices: [{ delta: {}, finish_reason: "tool_calls" }],
          x_groq: { usage: { prompt_tokens: 50, completion_tokens: 20 } },
        },
      ),
    );

    const events = await collect(service);

    expect(events).toEqual([
      { text: "Let me look." },
      { usage: { in: 50, out: 20 } },
      {
        toolCalls: [
          {
            id: "call-a",
            type: "function",
            function: { name: "get_profile_cv", arguments: "" },
          },
          {
            id: "call-b",
            type: "function",
            function: { name: "get_note", arguments: '{"noteId":"n1"}' },
          },
          // No id sent: one is made up, so its result can be matched.
          {
            id: "call_2",
            type: "function",
            function: { name: "list_agenda", arguments: "" },
          },
        ],
      },
    ]);
  });

  it("fails when the provider reports it stopped early", async () => {
    mockCreate.mockResolvedValue(
      chunks(
        { choices: [{ delta: { content: "Hel" } }] },
        { x_groq: { error: "over capacity" } },
      ),
    );

    await expect(collect(service)).rejects.toThrow(
      "The provider stopped the stream early.",
    );
  });

  it("keeps the provider's reason when it stops the stream early", async () => {
    mockCreate.mockResolvedValue(
      chunks({ x_groq: { error: "tool_use_failed" } }),
    );

    await expect(collect(service)).rejects.toMatchObject({
      providerError: "tool_use_failed",
    });
  });

  it.each([
    [
      "a 400 before the stream",
      { status: 400, error: { error: { code: "tool_use_failed" } } },
      true,
    ],
    [
      "an error event in the stream",
      { error: { code: "tool_use_failed" } },
      true,
    ],
    ["a chunk's error", { providerError: "tool_use_failed" }, true],
    ["a code on the error", { code: "tool_use_failed" }, true],
    [
      "another 400",
      { status: 400, error: { error: { code: "invalid_request" } } },
      false,
    ],
    ["a rate limit", { status: 429 }, false],
    ["nothing", null, false],
    ["a string", "tool_use_failed", false],
  ])("isMalformedToolCall: %s", (_label, error, expected) => {
    expect(isMalformedToolCall(error)).toBe(expected);
  });

  it("says when a round stopped at the output cap", async () => {
    mockCreate.mockResolvedValue(
      chunks(
        { choices: [{ delta: { content: "Cut mid" } }] },
        { choices: [{ delta: {}, finish_reason: "length" }] },
      ),
    );

    expect(await collect(service)).toEqual([
      { text: "Cut mid" },
      { truncated: true },
    ]);
  });

  it("says nothing of a round that stopped on its own", async () => {
    mockCreate.mockResolvedValue(
      chunks(
        { choices: [{ delta: { content: "Done." } }] },
        { choices: [{ delta: {}, finish_reason: "stop" }] },
      ),
    );

    expect(await collect(service)).toEqual([{ text: "Done." }]);
  });

  describe("describeProviderError", () => {
    it("gives the status, type, code and message of a 400, never the refused call", () => {
      const error = Object.assign(new Error("400"), {
        name: "BadRequestError",
        status: 400,
        error: {
          error: {
            message:
              'Tool call validation failed: parameters for tool list_applications did not match schema: errors: [`/status`: value must be one of "sent", got "en cours"]',
            type: "invalid_request_error",
            code: "tool_use_failed",
            failed_generation:
              '{"name":"list_applications","arguments":{"status":"en cours"}}',
          },
        },
      });

      const out = describeProviderError(error);

      expect(out).toBe(
        'BadRequestError status=400 type=invalid_request_error code=tool_use_failed message="Tool call validation failed: parameters for tool list_applications did not match schema: errors: [`/status`: value must be one of \\"…\\", got \\"…\\"]"',
      );
      expect(out).not.toContain("en cours");
      expect(out).not.toContain("arguments");
    });

    it("reads an error event of the stream, and a chunk's reason", () => {
      expect(
        describeProviderError(
          Object.assign(new Error(), {
            name: "Error",
            error: { type: "invalid_request_error", code: "tool_use_failed" },
          }),
        ),
      ).toBe("Error type=invalid_request_error code=tool_use_failed");
      expect(
        describeProviderError(
          Object.assign(new Error("The provider stopped the stream early."), {
            providerError: "tool_use_failed",
          }),
        ),
      ).toBe("Error code=tool_use_failed");
    });

    it("cuts a long message", () => {
      const out = describeProviderError({
        status: 500,
        error: { error: { message: "x".repeat(500) } },
      });

      expect(out).toBe(`status=500 message="${"x".repeat(200)}"`);
    });

    it.each([
      ["nothing", null],
      ["a string", "boom"],
      ["an empty object", {}],
    ])("says unknown for %s", (_label, error) => {
      expect(describeProviderError(error)).toBe("unknown");
    });
  });

  describe("with Mistral", () => {
    beforeEach(() => (process.env.MISTRAL_API_KEY = "test-key"));
    afterEach(() => delete process.env.MISTRAL_API_KEY);

    it("is available without a Groq key, on Mistral Large 4 with low reasoning effort", async () => {
      delete process.env.GROQ_API_KEY;
      mockCreate.mockResolvedValue(chunks());

      await collect(service);

      expect(service.isAvailable()).toBe(true);
      expect(service.model()).toBe("mistral-large-4-0");
      expect(mockCreate.mock.calls[0][0]).toMatchObject({
        model: "mistral-large-4-0",
        reasoning_effort: "low",
      });
    });

    it("yields the text sent in parts, never the reasoning, and the usage at the root of the last chunk", async () => {
      const thinking = {
        type: "thinking",
        thinking: [{ type: "text", text: "private thoughts" }],
      };
      mockCreate.mockResolvedValue(
        chunks(
          { choices: [{ delta: { content: [thinking] } }] },
          {
            choices: [
              { delta: { content: [thinking, { type: "text", text: "Hel" }] } },
            ],
          },
          {
            choices: [{ delta: { content: "lo" }, finish_reason: "stop" }],
            usage: { prompt_tokens: 21, completion_tokens: 9 },
          },
        ),
      );

      const events = await collect(service);

      expect(events).toEqual([
        { text: "Hel" },
        { text: "lo" },
        { usage: { in: 21, out: 9 } },
      ]);
    });

    it("asks it to carry on from the start of a reply, which it refuses as a last message", async () => {
      mockCreate.mockResolvedValue(chunks());
      const messages: TaliLlmMessage[] = [
        { role: "user", content: "Hi" },
        { role: "assistant", content: "Hello th" },
      ];

      await collect(service, undefined, messages);
      delete process.env.MISTRAL_API_KEY;
      await collect(service, undefined, messages);

      const [toMistral, toGroq] = mockCreate.mock.calls.map(
        ([body]) => body.messages,
      );
      expect(toMistral).toEqual([
        ...messages,
        { role: "system", content: expect.stringContaining("Carry on") },
      ]);
      expect(toGroq).toEqual(messages);
    });
  });

  it("lets a request error through", async () => {
    mockCreate.mockRejectedValue(
      Object.assign(new Error("429"), { status: 429 }),
    );

    await expect(collect(service)).rejects.toMatchObject({ status: 429 });
  });
});
