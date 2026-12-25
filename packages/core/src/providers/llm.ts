/*
 * LlmProvider interface + gateway. Providers return raw JSON text; the gateway
 * validates every output with Zod, retries once on an invalid answer, moves to
 * the fallback provider, and finally reports failure so the caller can use
 * template text. No vendor SDK is required; adapters own their fetch calls.
 */
import { z } from "zod";
import type { UsageSink } from "./errors";

export type LlmJsonRequest = {
  systemPrompt: string;
  payload: unknown;
  responseSchema: Record<string, unknown>;
  maxOutputTokens: number;
  temperature?: number;
};

export type LlmRawResult =
  | { ok: true; text: string; inputTokens?: number; outputTokens?: number }
  | { ok: false; error: string; rateLimited?: boolean };

export interface LlmProvider {
  readonly name: string;
  generateJson(request: LlmJsonRequest): Promise<LlmRawResult>;
}

export type LlmStructuredResult<T> =
  | { ok: true; data: T; provider: string; attempts: number }
  | { ok: false; data: null; provider: null; error: string; attempts: number };

/** Converts a Zod schema to JSON Schema and strips keys vendors reject. */
export function toLlmJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const raw = z.toJSONSchema(schema, { io: "output" }) as Record<string, unknown>;
  return stripKeys(raw, new Set(["$schema", "additionalProperties"])) as Record<string, unknown>;
}

function stripKeys(value: unknown, keys: Set<string>): unknown {
  if (Array.isArray(value)) return value.map((item) => stripKeys(item, keys));
  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      if (keys.has(key)) continue;
      output[key] = stripKeys(inner, keys);
    }
    return output;
  }
  return value;
}

export type LlmGatewayOptions = {
  providers: Array<LlmProvider | null | undefined>;
  onUsage?: UsageSink;
};

export class LlmGateway {
  private providers: LlmProvider[];
  private onUsage?: UsageSink;

  constructor(options: LlmGatewayOptions) {
    this.providers = options.providers.filter(
      (provider): provider is LlmProvider => Boolean(provider),
    );
    this.onUsage = options.onUsage;
  }

  /**
   * Asks each configured provider in order. An invalid JSON/schema answer is
   * retried once on the same provider, then the next provider is tried once.
   */
  async generateStructured<T>(input: {
    schema: z.ZodType<T>;
    systemPrompt: string;
    payload: unknown;
    maxOutputTokens?: number;
    temperature?: number;
  }): Promise<LlmStructuredResult<T>> {
    if (this.providers.length === 0) {
      return { ok: false, data: null, provider: null, error: "no_llm_provider_configured", attempts: 0 };
    }

    let responseSchema: Record<string, unknown>;
    try {
      responseSchema = toLlmJsonSchema(input.schema);
    } catch {
      return { ok: false, data: null, provider: null, error: "schema_error", attempts: 0 };
    }

    const request: LlmJsonRequest = {
      systemPrompt: input.systemPrompt,
      payload: input.payload,
      responseSchema,
      maxOutputTokens: input.maxOutputTokens ?? 2000,
      temperature: input.temperature,
    };

    let attempts = 0;
    let lastError = "llm_failed";

    for (const provider of this.providers) {
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        attempts += 1;
        let raw: LlmRawResult;
        try {
          raw = await provider.generateJson(request);
        } catch (error) {
          raw = { ok: false, error: error instanceof Error ? error.message : "provider_threw" };
        }
        if (this.onUsage) {
          void this.onUsage({
            provider: provider.name,
            units: 1,
            meta: raw.ok
              ? { inputTokens: raw.inputTokens, outputTokens: raw.outputTokens }
              : { error: raw.error },
          });
        }
        if (!raw.ok) {
          lastError = `${provider.name}:${raw.error}`;
          break;
        }
        let json: unknown;
        try {
          json = JSON.parse(raw.text);
        } catch {
          lastError = `${provider.name}:invalid_json`;
          continue;
        }
        const parsed = input.schema.safeParse(json);
        if (parsed.success) {
          return { ok: true, data: parsed.data, provider: provider.name, attempts };
        }
        lastError = `${provider.name}:schema_validation`;
      }
    }

    return { ok: false, data: null, provider: null, error: lastError, attempts };
  }
}

export function createLlmGateway(options: LlmGatewayOptions): LlmGateway {
  return new LlmGateway(options);
}

/** Fake LlmProvider for tests: scripted responses or a handler. */
export class FakeLlmProvider implements LlmProvider {
  readonly name: string;
  calls: LlmJsonRequest[] = [];
  private responses: Array<LlmRawResult | string>;
  private handler?: (request: LlmJsonRequest) => LlmRawResult | string | Promise<LlmRawResult | string>;

  constructor(options: {
    name?: string;
    responses?: Array<LlmRawResult | string>;
    handler?: (request: LlmJsonRequest) => LlmRawResult | string | Promise<LlmRawResult | string>;
  }) {
    this.name = options.name ?? "fake_llm";
    this.responses = options.responses ? [...options.responses] : [];
    this.handler = options.handler;
  }

  async generateJson(request: LlmJsonRequest): Promise<LlmRawResult> {
    this.calls.push(request);
    if (this.handler) {
      const result = await this.handler(request);
      return typeof result === "string" ? { ok: true, text: result } : result;
    }
    const next = this.responses.shift();
    if (next === undefined) return { ok: false, error: "no_scripted_response" };
    return typeof next === "string" ? { ok: true, text: next } : next;
  }
}
