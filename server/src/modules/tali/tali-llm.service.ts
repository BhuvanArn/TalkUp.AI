import { Injectable } from "@nestjs/common";
import Groq from "groq-sdk";

import { getGroqModel } from "@common/utils/groqExtraction";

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
 * Tali's own Groq client: unlike the one-shot callers, it streams, and it pins
 * a timeout and a single retry.
 */
@Injectable()
export class TaliLlmService {
  // Lazily built: the groq-sdk constructor throws on an empty key, which must
  // not take the server down at boot.
  private client?: Groq;

  private get groq(): Groq {
    if (!this.client) {
      this.client = new Groq({
        apiKey: process.env.GROQ_API_KEY,
        timeout: TALI_GROQ_TIMEOUT_MS,
        maxRetries: 1,
      });
    }
    return this.client;
  }

  isAvailable(): boolean {
    return Boolean(process.env.GROQ_API_KEY);
  }

  model(): string {
    return getGroqModel();
  }

  /**
   * Streams a reply. Aborting `signal` ends the iteration without an error.
   * Only `delta.content` is read: the model's reasoning is never read, kept or
   * passed on.
   */
  async *stream(
    messages: TaliLlmMessage[],
    signal: AbortSignal,
  ): AsyncGenerator<TaliLlmEvent> {
    const model = this.model();
    const stream = await this.groq.chat.completions.create(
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
      { signal },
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
