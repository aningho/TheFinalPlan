/*
 * Tavily adapter (search + extract). No scraping, no stealth anything; the
 * trimmed snippets/source URLs are all the rest of the system ever sees.
 */
import { z } from "zod";
import { ProviderError, type UsageSink } from "./errors";
import type { WebSearchItem, WebSearchProvider } from "./web-search";

const SEARCH_URL = "https://api.tavily.com/search";
const EXTRACT_URL = "https://api.tavily.com/extract";
const MAX_CONTENT_CHARS = 1600;

const searchSchema = z.object({
  results: z
    .array(
      z.object({
        title: z.string().default(""),
        url: z.string(),
        content: z.string().default(""),
        score: z.number().optional(),
        published_date: z.string().nullish(),
      }),
    )
    .default([]),
});

const extractSchema = z.object({
  results: z
    .array(z.object({ url: z.string(), raw_content: z.string().nullish() }))
    .default([]),
});

function safeHttpUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export type TavilyOptions = {
  apiKey: string;
  fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>;
  timeoutMs?: number;
  onUsage?: UsageSink;
};

export class TavilyWebSearchProvider implements WebSearchProvider {
  readonly name = "tavily";
  private apiKey: string;
  private fetchImpl: (input: string, init?: RequestInit) => Promise<Response>;
  private timeoutMs: number;
  private onUsage?: UsageSink;

  constructor(options: TavilyOptions) {
    this.apiKey = options.apiKey;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? 25_000;
    this.onUsage = options.onUsage;
  }

  private post(url: string, body: unknown): Promise<Response> {
    return this.fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
  }

  async search(input: {
    query: string;
    maxResults?: number;
    includeDomains?: string[];
  }): Promise<WebSearchItem[]> {
    if (!this.apiKey) throw new ProviderError("not_configured", "TAVILY_API_KEY is not set.");
    const body: Record<string, unknown> = {
      query: input.query.slice(0, 400),
      search_depth: "basic",
      chunks_per_source: 2,
      max_results: input.maxResults ?? 5,
      topic: "general",
      include_answer: false,
      include_published_date: true,
    };
    if (input.includeDomains?.length) body.include_domains = input.includeDomains;

    let response: Response;
    try {
      response = await this.post(SEARCH_URL, body);
    } catch {
      throw new ProviderError("network", "Could not reach Tavily search.");
    }
    if (this.onUsage) void this.onUsage({ provider: this.name, units: 1, meta: { op: "search" } });

    if (response.status === 429) {
      throw new ProviderError("rate_limited", "Tavily rate limit reached.", 429);
    }
    if (!response.ok) {
      throw new ProviderError("server_error", `Tavily returned HTTP ${response.status}.`, response.status);
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new ProviderError("bad_response", "Tavily returned unreadable JSON.");
    }
    const parsed = searchSchema.safeParse(payload);
    if (!parsed.success) {
      throw new ProviderError("bad_response", "Tavily returned an unexpected shape.");
    }

    const items: WebSearchItem[] = [];
    for (const result of parsed.data.results) {
      const url = safeHttpUrl(result.url);
      const content = result.content.trim().slice(0, MAX_CONTENT_CHARS);
      if (!url || !content) continue;
      items.push({
        title: result.title.trim().slice(0, 200) || url,
        url,
        content,
        score: result.score,
        publishedDate: result.published_date ?? undefined,
      });
    }
    return items;
  }

  async extract(input: { urls: string[] }): Promise<WebSearchItem[]> {
    if (!this.apiKey) return [];
    const urls = Array.from(
      new Set(input.urls.map((url) => safeHttpUrl(url)).filter((url): url is string => Boolean(url))),
    ).slice(0, 3);
    if (urls.length === 0) return [];

    let response: Response;
    try {
      response = await this.post(EXTRACT_URL, { urls });
    } catch {
      return [];
    }
    if (this.onUsage) void this.onUsage({ provider: this.name, units: 1, meta: { op: "extract" } });
    if (!response.ok) return [];

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return [];
    }
    const parsed = extractSchema.safeParse(payload);
    if (!parsed.success) return [];

    const items: WebSearchItem[] = [];
    for (const result of parsed.data.results) {
      const url = safeHttpUrl(result.url);
      const content = result.raw_content?.trim().slice(0, MAX_CONTENT_CHARS) ?? "";
      if (!url || !content) continue;
      items.push({ title: url, url, content });
    }
    return items;
  }
}

/** Fake web search provider for tests: returns scripted items. */
export class FakeWebSearchProvider implements WebSearchProvider {
  readonly name = "fake_search";
  items: WebSearchItem[];
  queries: string[] = [];

  constructor(items: WebSearchItem[] = []) {
    this.items = items;
  }

  async search(input: { query: string; maxResults?: number }): Promise<WebSearchItem[]> {
    this.queries.push(input.query);
    return this.items.slice(0, input.maxResults ?? 5);
  }

  async extract(): Promise<WebSearchItem[]> {
    return this.items;
  }
}
