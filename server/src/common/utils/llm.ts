import OpenAI from "openai";

/** Who runs the model. Both speak the same chat-completions API. */
export type LlmProvider = "mistral" | "groq";

/**
 * Longest wait for one request: a preparation path took up to 47 s with Mistral
 * Large 4 (24/12/2026, ten CVs). Asked again once at most: three minutes at
 * worst per call, and an application sent with a CV makes two in a row.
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

/** A setting left blank counts as not set. */
const setting = (name: string): string | undefined =>
  process.env[name]?.trim() || undefined;

/** Mistral as soon as it has a key, Groq otherwise. */
export function getLlmProvider(): LlmProvider {
  return setting("MISTRAL_API_KEY") ? "mistral" : "groq";
}

const apiKey = (provider: LlmProvider): string | undefined =>
  setting(provider === "mistral" ? "MISTRAL_API_KEY" : "GROQ_API_KEY");

/** Whether the server can call a model at all. */
export function isLlmConfigured(): boolean {
  return Boolean(apiKey(getLlmProvider()));
}

/** Id of the model behind every text the server asks for. */
export function getLlmModel(): string {
  const provider = getLlmProvider();
  return (
    setting(provider === "mistral" ? "MISTRAL_MODEL" : "GROQ_MODEL") ??
    DEFAULT_MODEL[provider]
  );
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

/**
 * The most a reply may use, reasoning included. Each provider has its own name
 * for it: Mistral documents `max_tokens` only, Groq has deprecated that one.
 */
export function outputCap(
  tokens: number,
): { max_tokens: number } | { max_completion_tokens: number } {
  return getLlmProvider() === "mistral"
    ? { max_tokens: tokens }
    : { max_completion_tokens: tokens };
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
      maxRetries: 1,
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

/**
 * A provider's text up to its first quote: what follows may echo the arguments
 * or the user's text. Not only what is between two quotes: the apostrophe of
 * "l'équipe" in a CV would pass for a closing one.
 */
const beforeQuote = (text: string): string =>
  text.replace(/["'“”‘’«][\s\S]*$/, "…");
const PROVIDER_MESSAGE_MAX_CHARS = 200;

/**
 * What the logs may say of a provider error: its HTTP status, type, code and
 * message, the message up to its first quote and 200 characters at most. Never
 * the arguments or the text the model wrote (`failed_generation`), never the
 * user's content: Mistral copies the request into the body of a 422, quoted or
 * not, so that message is left out whole. The SDK also puts the body in the
 * error's own message, which is why it is not read here.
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
    };
  };
  const body = failure.error ?? {};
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
    fields.push(`code=${beforeQuote(code).slice(0, 60)}`);
  }
  if (typeof body.message === "string" && failure.status !== 422) {
    const message = beforeQuote(body.message)
      .replace(/\s+/g, " ")
      .slice(0, PROVIDER_MESSAGE_MAX_CHARS);
    fields.push(`message=${JSON.stringify(message)}`);
  }
  return fields.join(" ") || "unknown";
};
