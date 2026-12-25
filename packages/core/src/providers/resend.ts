/*
 * Resend adapter used only by the email_outbox worker. Reads RESEND_API_KEY and
 * EMAIL_FROM from env.
 */
import type { EmailMessage } from "../schemas/booking";
import type { EmailProvider, EmailSendResult } from "./email";

export type ResendOptions = {
  apiKey: string;
  from: string;
  fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>;
  timeoutMs?: number;
};

export class ResendEmailProvider implements EmailProvider {
  readonly name = "resend";
  private apiKey: string;
  private from: string;
  private fetchImpl: (input: string, init?: RequestInit) => Promise<Response>;
  private timeoutMs: number;

  constructor(options: ResendOptions) {
    this.apiKey = options.apiKey;
    this.from = options.from;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? 15_000;
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (!this.apiKey || !this.from) return { ok: false, error: "resend_not_configured" };
    let response: Response;
    try {
      response = await this.fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          from: this.from,
          to: [message.to],
          subject: message.subject,
          text: message.body,
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      return { ok: false, error: "network" };
    }
    if (!response.ok) {
      return { ok: false, error: `resend_http_${response.status}` };
    }
    return { ok: true };
  }
}

/** Fake email provider for tests: records messages instead of sending. */
export class FakeEmailProvider implements EmailProvider {
  readonly name = "fake_email";
  sent: EmailMessage[] = [];
  failNext = 0;

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (this.failNext > 0) {
      this.failNext -= 1;
      return { ok: false, error: "simulated_failure" };
    }
    this.sent.push(message);
    return { ok: true };
  }
}
