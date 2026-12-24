import OpenAI from "openai";

/** Who runs the model. Both speak the same chat-completions API. */
export type LlmProvider = "mistral" | "groq";

/**
 * Longest wait for one request: a preparation path took up to 47 s with Mistral
 * Large 4 (24/12/2026, ten CVs). The SDK asks again twice at most, so a request
 * handler is never held for ever.
 */
const LLM_TIMEOUT_MS = 90_000;

const BASE_URL: Record<LlmProvider, string> = {
  // The European address: the default one, api.mistral.ai, promises no place.
  mistral: "https://api.eu.mistral.ai/v1",
  groq: "https://api.groq.com/openai/v1",
};

// Exact versions, never "latest": a model that changes by itself would change
// what we checked. Read from the env at call time, so that a model retired by
// its provider is a setting to change, not a redeploy.
const DEFAULT_MODEL: Record<LlmProvider, string> = {
  mistral: "mistral-large-4-0",
  groq: "openai/gpt-oss-120b",
};

/** Mistral as soon as it has a key, Groq otherwise. */
export function getLlmProvider(): LlmProvider {
  return process.env.MISTRAL_API_KEY ? "mistral" : "groq";
}

const apiKey = (provider: LlmProvider): string | undefined =>
  provider === "mistral"
    ? process.env.MISTRAL_API_KEY
    : process.env.GROQ_API_KEY;

/** Whether the server can call a model at all. */
export function isLlmConfigured(): boolean {
  return Boolean(apiKey(getLlmProvider()));
}

/** Id of the model behind every text the server asks for. */
export function getLlmModel(): string {
  const provider = getLlmProvider();
  const chosen =
    provider === "mistral" ? process.env.MISTRAL_MODEL : process.env.GROQ_MODEL;
  return chosen || DEFAULT_MODEL[provider];
}

/**
 * Asks a model to reason briefly. Its reasoning is slow, billed, and counts in
 * the output cap. Only for models known to take the setting: others refuse the
 * whole request.
 */
export function briefReasoning(model: string): { reasoning_effort?: "low" } {
  return /gpt-oss|^mistral-large-(4|latest)/.test(model)
    ? { reasoning_effort: "low" }
    : {};
}

const clients = new Map<LlmProvider, OpenAI>();

/**
 * The server's shared client, built on first use so that a missing key does not
 * keep the server from starting. Its timeout and retries are defaults: a caller
 * with other needs (Tali's stream) passes its own per request.
 */
export function getLlmClient(): OpenAI {
  const provider = getLlmProvider();
  let client = clients.get(provider);
  if (!client) {
    client = new OpenAI({
      // Never undefined: the SDK would look for an OpenAI key instead.
      apiKey: apiKey(provider) ?? null,
      baseURL: BASE_URL[provider],
      timeout: LLM_TIMEOUT_MS,
    });
    clients.set(provider, client);
  }
  return client;
}

/**
 * The text of a reply, or of a streamed piece of it. Mistral sends a list of
 * parts as soon as the model reasons, the reasoning in parts of its own: they
 * are left out.
 */
export function replyText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return (content as ({ type?: unknown; text?: unknown } | null)[])
    .map((part) =>
      part?.type === "text" && typeof part.text === "string" ? part.text : "",
    )
    .join("");
}

/** Text between quotes, which may echo the model's arguments. */
const QUOTED = /"[^"]*"|'[^']*'/g;
const PROVIDER_MESSAGE_MAX_CHARS = 200;

/**
 * What the logs may say of a provider error: its HTTP status, type, code and
 * message, the message without anything between quotes and cut at 200
 * characters. Never the arguments or the text the model wrote
 * (`failed_generation`), never the user's content: Mistral copies the request
 * into the body of a 422, and the SDK puts such a body in the error's message.
 */
export const describeProviderError = (error: unknown): string => {
  if (!error || typeof error !== "object") return "unknown";
  const failure = error as {
    name?: unknown;
    status?: unknown;
    providerError?: unknown;
    error?: {
      type?: unknown;
      code?: unknown;
      message?: unknown;
      error?: { type?: unknown; code?: unknown; message?: unknown };
    };
  };
  // Before the stream the body is `{error: {…}}`; in it, the error itself.
  const body = failure.error?.error ?? failure.error ?? {};
  const fields: string[] = [];
  // The SDK leaves "Error" in `name`; its class says a timeout from a refusal.
  if (failure.name === "Error") fields.push(error.constructor.name);
  else if (typeof failure.name === "string") fields.push(failure.name);
  if (typeof failure.status === "number") {
    fields.push(`status=${failure.status}`);
  }
  if (typeof body.type === "string") fields.push(`type=${body.type}`);
  const code =
    typeof body.code === "string" ? body.code : failure.providerError;
  if (typeof code === "string") {
    fields.push(`code=${code.replace(QUOTED, '"…"').slice(0, 60)}`);
  }
  if (typeof body.message === "string") {
    const message = body.message
      .replace(QUOTED, '"…"')
      .replace(/\s+/g, " ")
      .slice(0, PROVIDER_MESSAGE_MAX_CHARS);
    fields.push(`message=${JSON.stringify(message)}`);
  }
  return fields.join(" ") || "unknown";
};
