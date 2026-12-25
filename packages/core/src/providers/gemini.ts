/*
 * Gemini adapter using the REST generateContent endpoint with a JSON response
 * schema. Model id comes from env (GEMINI_MODEL); there is no model literal.
 */
import { z } from "zod";
import type { LlmJsonRequest, LlmProvider, LlmRawResult } from "./llm";

const responseSchema = z.object({
  candidates: z
    .array(
      z.object({
        finishReason: z.string().optional(),
        content: z
          .object({ parts: z.array(z.object({ text: z.string().optional() })).optional() })
          .optional(),
      }),
    )
    .optional(),
  usageMetadata: z
    .object({
      promptTokenCount: z.number().optional(),
      candidatesTokenCount: z.number().optional(),
    })
    .optional(),
});

export type GeminiProviderOptions = {
  apiKey: string;
  model: string;
  fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>;
  timeoutMs?: number;
};

export class GeminiLlmProvider implements LlmProvider {
  readonly name = "gemini";
  private apiKey: string;
  private model: string;
  private fetchImpl: (input: string, init?: RequestInit) => Promise<Response>;
  private timeoutMs: number;

  constructor(options: GeminiProviderOptions) {
    this.apiKey = options.apiKey;
    this.model = options.model;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? 60_000;
  }

  async generateJson(request: LlmJsonRequest): Promise<LlmRawResult> {
    if (!this.apiKey || !this.model) {
      return { ok: false, error: "gemini_not_configured" };
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      this.model,
    )}:generateContent`;
    const body = {
      systemInstruction: { parts: [{ text: request.systemPrompt }] },
      contents: [
        {
          role: "user",
          parts: [{ text: JSON.stringify({ payload: request.payload }) }],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: request.responseSchema,
        maxOutputTokens: request.maxOutputTokens,
        temperature: request.temperature ?? 0.4,
      },
    };

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": this.apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      return { ok: false, error: "network" };
    }

    if (response.status === 429) {
      return { ok: false, error: "rate_limited", rateLimited: true };
    }
    if (!response.ok) {
      return { ok: false, error: `gemini_http_${response.status}` };
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return { ok: false, error: "invalid_json" };
    }
    const parsed = responseSchema.safeParse(payload);
    if (!parsed.success) return { ok: false, error: "unexpected_response" };

    const candidate = parsed.data.candidates?.[0];
    if (candidate?.finishReason === "MAX_TOKENS") {
      return { ok: false, error: "truncated" };
    }
    const text = (candidate?.content?.parts ?? [])
      .map((part) => part.text ?? "")
      .join("")
      .trim();
    if (!text) return { ok: false, error: "empty_response" };

    return {
      ok: true,
      text,
      inputTokens: parsed.data.usageMetadata?.promptTokenCount,
      outputTokens: parsed.data.usageMetadata?.candidatesTokenCount,
    };
  }
}
