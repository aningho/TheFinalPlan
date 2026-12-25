/*
 * Plain-text notification templates. Request handlers and admin actions only
 * build these and insert rows into email_outbox; the worker sends them later.
 */
import { formatInr } from "../utils/money";

export type EmailContent = { subject: string; body: string };

export function newRequestAdminEmail(input: {
  brandName: string;
  requestId: string;
  startDate: string;
  totalInr: number;
  destinationName?: string | null;
  adminUrl: string;
}): EmailContent {
  const destination = input.destinationName ? ` to ${input.destinationName}` : "";
  return {
    subject: `New booking request${destination} — ${input.startDate}`,
    body: [
      `A new ${input.brandName} booking request arrived.`,
      ``,
      `Request: ${input.requestId}`,
      `Destination: ${input.destinationName ?? "Not available"}`,
      `Start date: ${input.startDate}`,
      `Quoted total: ${formatInr(input.totalInr)}`,
      ``,
      `Open the admin console: ${input.adminUrl}`,
    ].join("\n"),
  };
}

export function requestStatusUserEmail(input: {
  brandName: string;
  requestId: string;
  status: string;
  note?: string | null;
  userUrl: string;
}): EmailContent {
  return {
    subject: `${input.brandName} request status: ${input.status}`,
    body: [
      `Your ${input.brandName} request ${input.requestId} is now: ${input.status}.`,
      input.note ? `Note from the owner: ${input.note}` : "",
      ``,
      `Track it here: ${input.userUrl}`,
    ]
      .filter((line) => line !== undefined)
      .join("\n"),
  };
}

export function finalItineraryEmail(input: {
  brandName: string;
  requestId: string;
  startDate: string;
  totalInr: number;
  destinationName?: string | null;
  userUrl: string;
}): EmailContent {
  const destination = input.destinationName ? ` — ${input.destinationName}` : "";
  return {
    subject: `Your ${input.brandName} final itinerary is ready${destination}`,
    body: [
      `The owner has finished arranging your trip${destination}.`,
      ``,
      `Request: ${input.requestId}`,
      `Start date: ${input.startDate}`,
      `Total: ${formatInr(input.totalInr)}`,
      ``,
      `See vouchers and status in your account: ${input.userUrl}`,
      ``,
      `Open vouchers from your My Requests page.`,
    ].join("\n"),
  };
}

export function priceChangedEmail(input: {
  brandName: string;
  requestId: string;
  oldTotalInr: number;
  newTotalInr: number;
  changePct: number;
  adminUrl: string;
}): EmailContent {
  return {
    subject: `Price changed by ${input.changePct.toFixed(1)}% — request ${input.requestId}`,
    body: [
      `A re-check for ${input.brandName} request ${input.requestId} changed the total.`,
      `Old total: ${formatInr(input.oldTotalInr)}`,
      `New total: ${formatInr(input.newTotalInr)}`,
      `Change: ${input.changePct.toFixed(1)}%`,
      ``,
      `Review it in the admin console: ${input.adminUrl}`,
    ].join("\n"),
  };
}
