/*
 * E2E smoke: the user site home renders the brand and the ready-made trips
 * section (empty state when no plans are published yet). Runs without Supabase.
 */
import { expect, test } from "@playwright/test";

const WEB_URL = process.env.WEB_URL ?? "http://localhost:3000";

test("user home renders brand and plans section", async ({ page }) => {
  await page.goto(`${WEB_URL}/`);
  await expect(page.getByRole("link", { name: "TripBroker" }).first()).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /Ready-made trips, booked by a real person/i }),
  ).toBeVisible();
  await expect(page.getByText("Ready-made trips").first()).toBeVisible();
  await expect(page.getByRole("contentinfo")).toContainText("Rates By Exchange Rate API");
});
