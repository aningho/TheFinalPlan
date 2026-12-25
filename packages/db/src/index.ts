/*
 * Package entry: browser-safe config, cookie-based server client, query
 * helpers and row mappers. The service-role factory lives in ./admin only.
 */
export { getSupabasePublicConfig, type SupabasePublicConfig } from "./config";
export {
  createServerSupabaseClient,
  type CookieToSet,
  type SupabaseCookieAdapter,
} from "./server";
export * from "./queries";
export * from "./mappers";
export type * from "./types";
