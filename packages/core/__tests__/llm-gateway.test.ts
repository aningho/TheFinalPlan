/*
 * LLM gateway tests: Zod validation, one retry on invalid output, provider
 * fallback on rate limits, and degraded failure so callers use template text.
 */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createLlmGateway, FakeLlmProvider } from "../src/providers/llm";

const schema = z.object({ title: z.string().min(1) });
const request = {
  schema,
  systemPrompt: "Return a title.",
  payload: { day: 1 },
  maxOutputTokens: 200,
};

describe("LlmGateway", () => {
  it("returns validated data from the primary provider", async () => {
    const primary = new FakeLlmProvider({ responses: ['{"title":"Day one"}'] });
    const gateway = createLlmGateway({ providers: [primary] });
    const result = await gateway.generateStructured(request);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.title).toBe("Day one");
      expect(result.provider).toBe("fake_llm");
      expect(result.attempts).toBe(1);
    }
  });

  it("retries once on invalid JSON then succeeds", async () => {
    const primary = new FakeLlmProvider({
      responses: ["not json", '{"title":"Recovered"}'],
    });
    const gateway = createLlmGateway({ providers: [primary] });
    const result = await gateway.generateStructured(request);
    expect(result.ok).toBe(true);
    expect(primary.calls).toHaveLength(2);
    expect(result.attempts).toBe(2);
  });

  it("retries once on schema failure then falls back to the next provider", async () => {
    const primary = new FakeLlmProvider({
      name: "primary",
      responses: ['{"title":""}', '{"title":""}'],
    });
    const fallback = new FakeLlmProvider({
      name: "fallback",
      responses: ['{"title":"From fallback"}'],
    });
    const gateway = createLlmGateway({ providers: [primary, fallback] });
    const result = await gateway.generateStructured(request);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.provider).toBe("fallback");
    expect(primary.calls).toHaveLength(2);
    expect(fallback.calls).toHaveLength(1);
    expect(result.attempts).toBe(3);
  });

  it("moves to fallback immediately when the primary is rate limited", async () => {
    const primary = new FakeLlmProvider({
      name: "primary",
      responses: [{ ok: false, error: "rate_limited", rateLimited: true }],
    });
    const fallback = new FakeLlmProvider({
      name: "fallback",
      responses: ['{"title":"Fallback title"}'],
    });
    const gateway = createLlmGateway({ providers: [primary, fallback] });
    const result = await gateway.generateStructured(request);
    expect(result.ok).toBe(true);
    expect(primary.calls).toHaveLength(1);
    expect(fallback.calls).toHaveLength(1);
  });

  it("returns ok:false when every provider fails so template text can be used", async () => {
    const primary = new FakeLlmProvider({ responses: ["", ""] });
    const gateway = createLlmGateway({ providers: [primary] });
    const result = await gateway.generateStructured(request);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.data).toBeNull();
      expect(result.error.length).toBeGreaterThan(0);
    }
  });

  it("fails cleanly when no provider is configured", async () => {
    const gateway = createLlmGateway({ providers: [null] });
    const result = await gateway.generateStructured(request);
    expect(result.ok).toBe(false);
  });
});
