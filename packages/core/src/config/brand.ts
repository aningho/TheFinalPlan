/*
 * Single source of truth for brand strings. Nothing else in the codebase may
 * repeat the product name or marketing copy as a hardcoded literal.
 */
export const BRAND = {
  name: "TripBroker",
  tagline: "Ready-made trips, booked by a real person.",
  supportEmail: "support@tripbroker.example",
  domainPlaceholder: "tripbroker.example",
} as const;
