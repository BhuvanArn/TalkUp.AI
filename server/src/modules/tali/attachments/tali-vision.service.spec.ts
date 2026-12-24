import { Logger } from "@nestjs/common";

const mockCreate = jest.fn();
jest.mock("@common/utils/llm", () => ({
  ...jest.requireActual("@common/utils/llm"),
  getLlmClient: () => ({ chat: { completions: { create: mockCreate } } }),
}));

import { TALI_VISION_PROMPT, TaliVisionService } from "./tali-vision.service";

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0x00]);

describe("TaliVisionService", () => {
  const env = { ...process.env };
  let budget: { assertAvailable: jest.Mock; add: jest.Mock };
  let service: TaliVisionService;
  const signal = new AbortController().signal;

  beforeEach(() => {
    process.env.GROQ_VISION_MODEL = "qwen/qwen3.8-27b";
    process.env.GROQ_API_KEY = "test-key";
    delete process.env.MISTRAL_API_KEY;
    delete process.env.MISTRAL_MODEL;
    budget = {
      assertAvailable: jest.fn().mockResolvedValue(undefined),
      add: jest.fn().mockResolvedValue(undefined),
    };
    mockCreate.mockReset().mockResolvedValue({
      choices: [{ message: { content: "A job post." } }],
      usage: { total_tokens: 1300 },
    });
    service = new TaliVisionService(budget as any);
    jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.env = { ...env };
  });

  it("sends the image alone with the prompt, and debits the usage", async () => {
    await expect(service.describe("user-1", JPEG, signal)).resolves.toBe(
      "A job post.",
    );
    const [body, options] = mockCreate.mock.calls[0];
    expect(body.model).toBe("qwen/qwen3.8-27b");
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].content).toEqual([
      { type: "text", text: TALI_VISION_PROMPT },
      {
        type: "image_url",
        image_url: { url: `data:image/jpeg;base64,${JPEG.toString("base64")}` },
      },
    ]);
    expect(options).toMatchObject({ signal, maxRetries: 0 });
    expect(budget.add).toHaveBeenCalledWith("user-1", 1300);
  });

  it("uses Tali's own model with Mistral, whatever Groq's vision model is", async () => {
    process.env.MISTRAL_API_KEY = "test-key";
    delete process.env.GROQ_VISION_MODEL;
    mockCreate.mockResolvedValue({
      choices: [
        {
          message: {
            content: [
              { type: "thinking", thinking: [{ type: "text", text: "hmm" }] },
              { type: "text", text: "A photo." },
            ],
          },
        },
      ],
    });

    await expect(service.describe("user-1", JPEG, signal)).resolves.toBe(
      "A photo.",
    );
    expect(mockCreate.mock.calls[0][0]).toMatchObject({
      model: "mistral-large-4-0",
      reasoning_effort: "low",
    });
  });

  it("drops a thinking model's reasoning from the reply", async () => {
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: "<think>hmm</think>\nA photo." } }],
    });
    await expect(service.describe("user-1", JPEG, signal)).resolves.toBe(
      "A photo.",
    );
    expect(budget.add).toHaveBeenCalledWith("user-1", 0);
  });

  it.each([
    ["no model is set", () => delete process.env.GROQ_VISION_MODEL],
    ["the model is blank", () => (process.env.GROQ_VISION_MODEL = "  ")],
    ["there is no key", () => delete process.env.GROQ_API_KEY],
  ])("gives null without calling the model when %s", async (_label, setUp) => {
    setUp();
    await expect(service.describe("user-1", JPEG, signal)).resolves.toBeNull();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("gives null without calling the model when the budget is spent", async () => {
    budget.assertAvailable.mockRejectedValue(new Error("quota"));
    await expect(service.describe("user-1", JPEG, signal)).resolves.toBeNull();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("gives null when the call fails", async () => {
    mockCreate.mockRejectedValue(
      Object.assign(new Error("Bad request"), { status: 400 }),
    );
    await expect(service.describe("user-1", JPEG, signal)).resolves.toBeNull();
  });

  it("gives null for an empty description", async () => {
    mockCreate.mockResolvedValue({ choices: [{ message: { content: "" } }] });
    await expect(service.describe("user-1", JPEG, signal)).resolves.toBeNull();
  });
});
