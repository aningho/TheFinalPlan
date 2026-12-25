/*
 * Env-driven provider factories. This is the only place provider selection is
 * decided; pages, components and business logic ask for a provider by role.
 */
import { ExchangeRateApiProvider } from "./exchange-rate-api";
import type { CurrencyProvider, FxStore } from "./currency";
import type { UsageSink } from "./errors";
import { GeminiLlmProvider } from "./gemini";
import { GooglePlacesProvider } from "./google-places";
import { GoogleRoutesProvider } from "./google-routes";
import { GroqLlmProvider } from "./groq";
import { LlmGateway } from "./llm";
import { OpenMeteoProvider } from "./open-meteo";
import { OsrmRoutesProvider } from "./osrm-routes";
import type { PlacesProvider } from "./places";
import { ResendEmailProvider } from "./resend";
import type { RoutesProvider } from "./routes";
import { TavilyWebSearchProvider } from "./tavily";
import type { WebSearchProvider } from "./web-search";
import { DisabledWeatherProvider, type WeatherProvider } from "./weather";

type Env = Record<string, string | undefined>;

function intOr(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function createPlacesProviderFromEnv(
  env: Env = process.env,
  onUsage?: UsageSink,
): PlacesProvider | null {
  const apiKey = env.GOOGLE_MAPS_API_KEY?.trim();
  if (!apiKey) return null;
  return new GooglePlacesProvider({ apiKey, onUsage });
}

export function createRoutesProviderFromEnv(
  env: Env = process.env,
  onUsage?: UsageSink,
): RoutesProvider | null {
  const kind = (env.ROUTES_PROVIDER ?? "google").trim().toLowerCase();
  if (kind === "osrm") {
    return new OsrmRoutesProvider({
      baseUrl: env.OSRM_BASE_URL?.trim() || undefined,
      profile: env.OSRM_PROFILE?.trim() || undefined,
      userAgent: env.OSRM_USER_AGENT?.trim() || undefined,
      timeoutMs: intOr(env.OSRM_TIMEOUT_MS, 8000),
      onUsage,
    });
  }
  const apiKey = env.GOOGLE_MAPS_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleRoutesProvider({ apiKey, onUsage });
}

export function createWeatherProviderFromEnv(
  env: Env = process.env,
  onUsage?: UsageSink,
): WeatherProvider {
  if ((env.WEATHER_ENABLED ?? "").trim().toLowerCase() !== "true") {
    return new DisabledWeatherProvider();
  }
  return new OpenMeteoProvider({
    apiKey: env.OPEN_METEO_API_KEY?.trim() || undefined,
    baseUrl: env.OPEN_METEO_BASE_URL?.trim() || undefined,
    onUsage,
  });
}

export function createCurrencyProviderFromEnv(
  env: Env = process.env,
  store: FxStore | null,
  onUsage?: UsageSink,
): CurrencyProvider {
  void env;
  return new ExchangeRateApiProvider({ store, onUsage });
}

export function createWebSearchProviderFromEnv(
  env: Env = process.env,
  onUsage?: UsageSink,
): WebSearchProvider | null {
  const apiKey = env.TAVILY_API_KEY?.trim();
  if (!apiKey) return null;
  return new TavilyWebSearchProvider({ apiKey, onUsage });
}

export function createEmailProviderFromEnv(env: Env = process.env) {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim();
  if (!apiKey || !from) return null;
  return new ResendEmailProvider({ apiKey, from });
}

function llmProviderFor(kind: string, env: Env): GeminiLlmProvider | GroqLlmProvider | null {
  if (kind === "gemini") {
    const apiKey = env.GEMINI_API_KEY?.trim();
    const model = env.GEMINI_MODEL?.trim();
    if (!apiKey || !model) return null;
    return new GeminiLlmProvider({ apiKey, model });
  }
  if (kind === "groq") {
    const apiKey = env.GROQ_API_KEY?.trim();
    const model = env.GROQ_MODEL?.trim();
    if (!apiKey || !model) return null;
    return new GroqLlmProvider({ apiKey, model });
  }
  return null;
}

export function createLlmGatewayFromEnv(
  env: Env = process.env,
  onUsage?: UsageSink,
): LlmGateway {
  const primaryKind = (env.LLM_PRIMARY?.trim() || "gemini").toLowerCase();
  const fallbackKind = (env.LLM_FALLBACK?.trim() || "groq").toLowerCase();
  const providers = [
    llmProviderFor(primaryKind, env),
    fallbackKind !== primaryKind ? llmProviderFor(fallbackKind, env) : null,
  ];
  return new LlmGateway({ providers, onUsage });
}
