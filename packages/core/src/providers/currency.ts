/*
 * CurrencyProvider interface plus a tiny store contract used to cache rates in
 * the fx_rates table (at most one remote fetch per 24 h).
 */
export type StoredFxRate = {
  base: string;
  quote: string;
  rate: number;
  fetched_at: string;
};

export type FxResult = StoredFxRate & { source: "live" | "stored" };

export type FxStore = {
  read(base: string, quote: string): Promise<StoredFxRate | null>;
  write(rate: StoredFxRate): Promise<void>;
};

export interface CurrencyProvider {
  readonly name: string;
  readonly attribution: string;
  getRate(base: string, quote: string): Promise<FxResult | null>;
}

export class InMemoryFxStore implements FxStore {
  private rates = new Map<string, StoredFxRate>();

  async read(base: string, quote: string): Promise<StoredFxRate | null> {
    return this.rates.get(`${base}:${quote}`) ?? null;
  }

  async write(rate: StoredFxRate): Promise<void> {
    this.rates.set(`${rate.base}:${rate.quote}`, rate);
  }
}
