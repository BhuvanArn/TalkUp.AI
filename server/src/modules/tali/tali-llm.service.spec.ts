import { getGroqClient } from "@common/utils/groqExtraction";

import { TaliLlmService } from "./tali-llm.service";

const mockCreate = jest.fn();

jest.mock("groq-sdk", () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    chat: { completions: { create: mockCreate } },
  })),
}));

async function* chunks(...items: unknown[]) {
  for (const item of items) yield item;
}

const collect = async (service: TaliLlmService, signal?: AbortSignal) => {
  const events = [];
  const messages = [{ role: "user" as const, content: "Hi" }];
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

  it("calls Groq through the server's shared client", async () => {
    mockCreate.mockResolvedValue(chunks());

    await collect(service);
    await collect(service);

    expect(mockCreate).toHaveBeenCalledTimes(2);
    expect(getGroqClient().chat.completions.create).toBe(mockCreate);
  });

  it("asks for a stream, capped at 1 500 tokens, with low reasoning effort, a 60 s timeout and one retry", async () => {
    mockCreate.mockResolvedValue(chunks());
    const controller = new AbortController();

    await collect(service, controller.signal);

    const [body, options] = mockCreate.mock.calls[0];
    expect(body).toMatchObject({
      model: "openai/gpt-oss-120b",
      messages: [{ role: "user", content: "Hi" }],
      stream: true,
      max_completion_tokens: 1500,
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

  it("lets a request error through", async () => {
    mockCreate.mockRejectedValue(
      Object.assign(new Error("429"), { status: 429 }),
    );

    await expect(collect(service)).rejects.toMatchObject({ status: 429 });
  });
});
