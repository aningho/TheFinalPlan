/*
 * Notification template tests: every queued email has a subject + body with
 * the expected facts and Indian-rupee formatting.
 */
import { describe, expect, it } from "vitest";
import {
  finalItineraryEmail,
  newRequestAdminEmail,
  priceChangedEmail,
  requestStatusUserEmail,
} from "../src/notifications/emails";

describe("email templates", () => {
  it("builds the new-request admin alert", () => {
    const content = newRequestAdminEmail({
      brandName: "TripBroker",
      requestId: "req-123",
      startDate: "2026-12-25",
      totalInr: 20520,
      destinationName: "Testland",
      adminUrl: "https://example.test/requests/req-123",
    });
    expect(content.subject).toContain("New booking request");
    expect(content.body).toContain("req-123");
    expect(content.body).toContain("₹20,520");
  });

  it("builds the status-change user email", () => {
    const content = requestStatusUserEmail({
      brandName: "TripBroker",
      requestId: "req-123",
      status: "in_progress",
      note: "Booked the first hotel.",
      userUrl: "https://example.test/requests/req-123",
    });
    expect(content.subject).toContain("in_progress");
    expect(content.body).toContain("Booked the first hotel.");
  });

  it("builds the final itinerary and price-changed alerts", () => {
    const final = finalItineraryEmail({
      brandName: "TripBroker",
      requestId: "req-123",
      startDate: "2026-12-25",
      totalInr: 21000,
      destinationName: "Testland",
      userUrl: "https://example.test/requests/req-123",
    });
    expect(final.subject).toContain("final itinerary");
    expect(final.body).toContain("₹21,000");

    const changed = priceChangedEmail({
      brandName: "TripBroker",
      requestId: "req-123",
      oldTotalInr: 20000,
      newTotalInr: 22500,
      changePct: 12.5,
      adminUrl: "https://example.test/requests/req-123",
    });
    expect(changed.subject).toContain("12.5%");
    expect(changed.body).toContain("₹22,500");
  });
});
