/*
 * Shared provider error type and usage sink. Every vendor call reports units
 * through the sink so usage_log can be populated by the server that owns it.
 */
export type ProviderErrorCode =
  | "not_configured"
  | "rate_limited"
  | "unauthorized"
  | "bad_request"
  | "bad_response"
  | "network"
  | "server_error";

export class ProviderError extends Error {
  code: ProviderErrorCode;
  status: number | null;

  constructor(code: ProviderErrorCode, message: string, status: number | null = null) {
    super(message);
    this.name = "ProviderError";
    this.code = code;
    this.status = status;
  }
}

export type ProviderUsage = {
  provider: string;
  units: number;
  meta?: Record<string, unknown>;
};

export type UsageSink = (usage: ProviderUsage) => void | Promise<void>;
