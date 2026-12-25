/*
 * Currency adapter tests: 24 h stored rate, remote refresh, 429 fallback.
 */
import { describe, expect, it } from "vitest";
import { InMemoryFxStore } from "../src/providers/currency";
import { ExchangeRateApiProvider } from "../src/providers/exchange-rate-api";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("ExchangeRateApiProvider", () => {
  it("fetches once, stores the rate and serves it for 24 hours", async () => {
    const store = new InMemoryFxStore();
    let calls = 0;
    let now = Date.parse("2026-12-25T00:00:00.000Z");
    const provider = new ExchangeRateApiProvider({
      store,
      ttlHours: 24,
      now: () => now,
      fetchImpl: async () => {
        calls += 1;
        return jsonResponse({ result: "success", rates: { INR: 0.0033 } });
      },
    });

    const first = await provider.getRate("VND", "INR");
    expect(first?.source).toBe("live");
    expect(first?.rate).toBe(0.0033);
    expect(calls).toBe(1);

    now += 2 * 3_600_000;
    const second = await provider.getRate("VND", "INR");
    expect(second?.source).toBe("stored");
    expect(calls).toBe(1);

    now += 25 * 3_600_000;
    await provider.getRate("VND", "INR");
    expect(calls).toBe(2);
  });

  it("returns the last stored rate on 429", async () => {
    const store = new InMemoryFxStore();
    await store.write({
      base: "VND",
      quote: "INR",
      rate: 0.0034,
      fetched_at: "2020-01-01T00:00:00.000Z",
    });
    const provider = new ExchangeRateApiProvider({
      store,
      fetchImpl: async () => jsonResponse({}, 429),
    });
    const result = await provider.getRate("VND", "INR");
    expect(result?.source).toBe("stored");
    expect(result?.rate).toBe(0.0034);
    expect(provider.attribution).toBe("Rates By Exchange Rate API");
  });

  it("returns null when no rate exists and the network fails", async () => {
    const provider = new ExchangeRateApiProvider({
      store: new InMemoryFxStore(),
      fetchImpl: async () => {
        throw new Error("offline");
      },
    });
    expect(await provider.getRate("VND", "INR")).toBeNull();
  });
});
