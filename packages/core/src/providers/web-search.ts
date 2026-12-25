/*
 * WebSearchProvider interface. Tavily is the only web source; every result
 * becomes a 'web' tagged value with its own source_url.
 */
export type WebSearchItem = {
  title: string;
  url: string;
  content: string;
  score?: number;
  publishedDate?: string;
};

export interface WebSearchProvider {
  readonly name: string;
  search(input: {
    query: string;
    maxResults?: number;
    includeDomains?: string[];
  }): Promise<WebSearchItem[]>;
  extract?(input: { urls: string[] }): Promise<WebSearchItem[]>;
}
