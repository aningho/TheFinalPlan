/*
 * Extracts a single web price from Tavily snippets using the LLM, without any
 * currency conversion (the LLM only extracts; the pricing engine converts).
 * The returned value is tagged 'web' with a source URL that must be one of the
 * search results, and always needs verification.
 */
import { z } from "zod";
import type { LlmGateway } from "../providers/llm";
import type { WebSearchProvider } from "../providers/web-search";
import { tagWeb, type TaggedMoney } from "../schemas/tags";

const extractedSchema = z.object({
  amount: z.number().positive().nullable(),
  currency: z.string().regex(/^[A-Za-z]{3}$/).nullable(),
  source_url: z.string().nullable(),
});

export async function lookupWebPrice(input: {
  search: WebSearchProvider | null;
  llm: LlmGateway;
  query: string;
  now?: () => Date;
}): Promise<TaggedMoney | null> {
  if (!input.search) return null;

  let results;
  try {
    results = await input.search.search({ query: input.query, maxResults: 4 });
  } catch {
    return null;
  }
  if (results.length === 0) return null;

  const allowedUrls = new Set(results.map((result) => result.url));
  const snippets = results.map((result) => ({
    title: result.title,
    url: result.url,
    content: result.content.slice(0, 800),
  }));

  const extraction = await input.llm.generateStructured({
    schema: extractedSchema,
    systemPrompt:
      "Extract one clearly stated ticket or fare price from the provided web snippets. Return amount as a plain number, currency as a three-letter ISO code, and source_url equal to the URL of the snippet it came from. If no price is clearly stated, return nulls. Never convert currencies and never guess.",
    payload: { snippets },
    maxOutputTokens: 400,
    temperature: 0,
  });
  if (!extraction.ok) return null;

  const { amount, currency, source_url } = extraction.data;
  if (amount === null || currency === null || !source_url) return null;
  if (!allowedUrls.has(source_url)) return null;

  const now = input.now?.() ?? new Date();
  return {
    ...tagWeb(amount, source_url, now.toISOString()),
    currency: currency.toUpperCase(),
  } as TaggedMoney;
}
