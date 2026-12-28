import { Injectable } from "@nestjs/common";
import type { ChatCompletionChunk } from "openai/resources/chat/completions";

import {
  briefReasoning,
  getLlmClient,
  getLlmModel,
  getLlmProvider,
  isLlmConfigured,
  outputCap,
  replyText,
} from "@common/utils/llm";

import { TALI_LLM_TIMEOUT_MS, TALI_MAX_OUTPUT_TOKENS } from "./tali.config";
import type { TaliToolDefinition } from "./tools/tali-tools";

/** A tool call the model wrote. Its arguments are untrusted JSON text. */
export interface TaliLlmToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export type TaliLlmMessage =
  | { role: "system" | "user"; content: string }
  /**
   * A reply. With `tool_calls`, a round that ended in tool calls, sent back
   * with their results; its content is then null when it had no text.
   */
  | {
      role: "assistant";
      content: string | null;
      tool_calls?: TaliLlmToolCall[];
    }
  | { role: "tool"; tool_call_id: string; content: string };

/**
 * A piece of the reply, the real token usage sent with the last chunk, the
 * fact that the round hit the output cap, or — once the round is over — the
 * tools the model asked for.
 */
export interface TaliLlmEvent {
  text?: string;
  usage?: { in: number; out: number };
  /** `finish_reason: "length"`: the round stopped at the output cap. */
  truncated?: boolean;
  toolCalls?: TaliLlmToolCall[];
}

const TOOL_USE_FAILED = "tool_use_failed";

/**
 * Whether Groq refused a tool call the model wrote (`tool_use_failed`): a 400
 * before the stream, an error event in it, or `x_groq.error` on a chunk.
 */
export const isMalformedToolCall = (error: unknown): boolean => {
  const failure = error as {
    code?: unknown;
    providerError?: unknown;
    error?: { code?: unknown };
  } | null;
  if (!failure || typeof failure !== "object") return false;
  return [failure.code, failure.providerError, failure.error?.code].some(
    (value) => typeof value === "string" && value.includes(TOOL_USE_FAILED),
  );
};

/** What Groq adds to the last chunk, or to the one that ends in an error. */
interface GroqChunk extends ChatCompletionChunk {
  x_groq?: {
    error?: string;
    usage?: { prompt_tokens: number; completion_tokens: number };
  };
}

const CARRY_ON =
  "Your reply above was interrupted. Carry on from its last word: write only " +
  "what comes next, without repeating or introducing it.";

/**
 * Mistral refuses a request that ends with the start of a reply, which Groq
 * continues by itself: it is asked to carry on instead.
 */
const forMistral = (messages: TaliLlmMessage[]): TaliLlmMessage[] =>
  messages.at(-1)?.role === "assistant"
    ? [...messages, { role: "system", content: CARRY_ON }]
    : messages;

/** Tool calls arrive in pieces, keyed by their index in the round. */
interface PendingToolCall {
  id: string;
  name: string;
  arguments: string;
}

/**
 * Tali's calls to the model, on the server's shared client. Unlike the one-shot
 * callers it streams, and it pins its own timeout and a single retry on each
 * request. The retry covers a 429 before the stream starts: the SDK waits the
 * provider's `retry-after` (its own short backoff without one, or past a
 * minute) and asks once more; a second 429 reaches the caller
 * (`tali.provider_busy`).
 */
@Injectable()
export class TaliLlmService {
  isAvailable(): boolean {
    return isLlmConfigured();
  }

  model(): string {
    return getLlmModel();
  }

  /**
   * Streams one round of a reply. Aborting ends the iteration, or rejects with
   * `APIUserAbortError` before the first chunk.
   * Only the text and the tool calls are read: the model's reasoning is never
   * read, kept or passed on.
   *
   * With `tools`, the model may end the round with tool calls instead of, or
   * after, some text: they are put together from their streamed pieces and
   * yielded once, when the stream ends. Without `tools` it is meant to answer:
   * `gpt-oss` may still write a call (even to a tool it was never offered),
   * which Groq refuses, so the caller also tells it to answer in text.
   */
  async *stream(
    messages: TaliLlmMessage[],
    signal: AbortSignal,
    tools?: TaliToolDefinition[],
  ): AsyncGenerator<TaliLlmEvent> {
    const model = this.model();
    const mistral = getLlmProvider() === "mistral";
    const last = messages.at(-1);
    // Asked to carry on, Mistral starts on a new word without its space.
    let missingSpace =
      mistral && last?.role === "assistant" && /\S$/.test(last.content ?? "");
    const stream = await getLlmClient().chat.completions.create(
      {
        model,
        messages: mistral ? forMistral(messages) : messages,
        ...(tools?.length ? { tools, tool_choice: "auto" as const } : {}),
        temperature: 0.6,
        ...outputCap(TALI_MAX_OUTPUT_TOKENS),
        stream: true,
        ...briefReasoning(model),
      },
      { signal, timeout: TALI_LLM_TIMEOUT_MS, maxRetries: 1 },
    );

    const pending = new Map<number, PendingToolCall>();
    for await (const chunk of stream as AsyncIterable<GroqChunk>) {
      const choice = chunk.choices?.[0];
      const finish: string | null | undefined = choice?.finish_reason;
      // Mistral ends a stream it cannot finish with the reason "error".
      const stopped = chunk.x_groq?.error ?? (finish === "error" && finish);
      if (stopped) {
        // The provider's reason is kept for `isMalformedToolCall`; it is a
        // code, not content.
        throw Object.assign(
          new Error("The provider stopped the stream early."),
          { providerError: stopped },
        );
      }
      if (finish === "length") yield { truncated: true };
      const delta = choice?.delta;
      const text = replyText(delta?.content);
      if (text) {
        const glued = missingSpace && !/^[\s.,;:!?)\]…]/.test(text);
        yield { text: glued ? ` ${text}` : text };
        missingSpace = false;
      }

      for (const piece of delta?.tool_calls ?? []) {
        const call = pending.get(piece.index) ?? {
          id: "",
          name: "",
          arguments: "",
        };
        if (piece.id && !call.id) call.id = piece.id;
        if (piece.function?.name && !call.name) call.name = piece.function.name;
        if (piece.function?.arguments) {
          call.arguments += piece.function.arguments;
        }
        pending.set(piece.index, call);
      }

      const usage = chunk.usage ?? chunk.x_groq?.usage;
      if (usage) {
        yield {
          usage: { in: usage.prompt_tokens, out: usage.completion_tokens },
        };
      }
    }

    if (pending.size) {
      yield {
        toolCalls: [...pending.entries()]
          .sort(([a], [b]) => a - b)
          .map(([index, call]) => ({
            // Results are matched to calls by id: one must exist.
            id: call.id || `call_${index}`,
            type: "function" as const,
            function: { name: call.name, arguments: call.arguments },
          })),
      };
    }
  }
}
