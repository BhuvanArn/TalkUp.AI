import { Injectable } from "@nestjs/common";

import { getGroqClient, getGroqModel } from "@common/utils/groqExtraction";

import { TALI_GROQ_TIMEOUT_MS, TALI_MAX_OUTPUT_TOKENS } from "./tali.config";

export interface TaliLlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** A piece of the reply, or the real token usage sent with the last chunk. */
export interface TaliLlmEvent {
  text?: string;
  usage?: { in: number; out: number };
}

/**
 * Tali's calls to Groq, on the server's shared client. Unlike the one-shot
 * callers it streams, and it pins its own timeout and a single retry on each
 * request.
 */
@Injectable()
export class TaliLlmService {
  isAvailable(): boolean {
    return Boolean(process.env.GROQ_API_KEY);
  }

  model(): string {
    return getGroqModel();
  }

  /**
   * Streams a reply. Aborting ends the iteration, or rejects with
   * `APIUserAbortError` before the first chunk.
   * Only `delta.content` is read: the model's reasoning is never read, kept or
   * passed on.
   */
  async *stream(
    messages: TaliLlmMessage[],
    signal: AbortSignal,
  ): AsyncGenerator<TaliLlmEvent> {
    const model = this.model();
    const stream = await getGroqClient().chat.completions.create(
      {
        model,
        messages,
        temperature: 0.6,
        max_completion_tokens: TALI_MAX_OUTPUT_TOKENS,
        stream: true,
        // gpt-oss reasons before it answers, and that reasoning counts in the
        // output cap. Other models reject the parameter.
        ...(model.includes("gpt-oss")
          ? { reasoning_effort: "low" as const }
          : {}),
      },
      { signal, timeout: TALI_GROQ_TIMEOUT_MS, maxRetries: 1 },
    );

    for await (const chunk of stream) {
      if (chunk.x_groq?.error) {
        throw new Error("The provider stopped the stream early.");
      }
      const text = chunk.choices?.[0]?.delta?.content;
      if (text) yield { text };

      const usage = chunk.x_groq?.usage;
      if (usage) {
        yield {
          usage: { in: usage.prompt_tokens, out: usage.completion_tokens },
        };
      }
    }
  }
}
