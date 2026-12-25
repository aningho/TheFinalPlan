/*
 * Groq adapter (OpenAI-compatible chat completions, JSON object mode).
 * The model id comes from env (GROQ_MODEL); no model literal lives here.
 */
import { z } from "zod";
import type { LlmJsonRequest, LlmProvider, LlmRawResult } from "./llm";

const responseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().optional() }).optional(),
        finish_reason: z.string().optional(),
      }),
    )
    .optional(),
  usage: z
    .object({
      prompt_tokens: z.number().optional(),
      completion_tokens: z.number().optional(),
    })
    .optional(),
});

export type GroqProviderOptions = {
  apiKey: string;
  model: string;
  fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>;
  timeoutMs?: number;
};

export class GroqLlmProvider implements LlmProvider {
  readonly name = "groq";
  private apiKey: string;
  private model: string;
  private fetchImpl: (input: string, init?: RequestInit) => Promise<Response>;
  private timeoutMs: number;

  constructor(options: GroqProviderOptions) {
    this.apiKey = options.apiKey;
    this.model = options.model;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? 60_000;
  }

  async generateJson(request: LlmJsonRequest): Promise<LlmRawResult> {
    if (!this.apiKey || !this.model) return { ok: false, error: "groq_not_configured" };

    const systemPrompt = `${request.systemPrompt}\nReturn only JSON matching this JSON Schema: ${JSON.stringify(request.responseSchema)}`;
    const body = {
      model: this.model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: JSON.stringify({ payload: request.payload }) },
      ],
      response_format: { type: "json_object" },
      max_tokens: request.maxOutputTokens,
      temperature: request.temperature ?? 0.4,
    };

    let response: Response;
    try {
      response = await this.fetchImpl("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      return { ok: false, error: "network" };
    }

    if (response.status === 429) return { ok: false, error: "rate_limited", rateLimited: true };
    if (!response.ok) return { ok: false, error: `groq_http_${response.status}` };

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return { ok: false, error: "invalid_json" };
    }
    const parsed = responseSchema.safeParse(payload);
    if (!parsed.success) return { ok: false, error: "unexpected_response" };

    const choice = parsed.data.choices?.[0];
    if (choice?.finish_reason === "length") return { ok: false, error: "truncated" };
    const text = choice?.message?.content?.trim();
    if (!text) return { ok: false, error: "empty_response" };

    return {
      ok: true,
      text,
      inputTokens: parsed.data.usage?.prompt_tokens,
      outputTokens: parsed.data.usage?.completion_tokens,
    };
  }
}
