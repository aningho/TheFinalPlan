/*
 * EmailProvider interface. Only the email_outbox worker sends mail; request
 * handlers queue rows and never send inline.
 */
import type { EmailMessage } from "../schemas/booking";

export type EmailSendResult = { ok: boolean; error?: string };

export interface EmailProvider {
  readonly name: string;
  send(message: EmailMessage): Promise<EmailSendResult>;
}
