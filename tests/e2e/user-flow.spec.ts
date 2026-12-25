/*
 * E2E (b): user signs up, opens a published plan, picks dates, adds it to the
 * cart and sends a booking request. Requires a live Supabase project with
 * migrations + seed applied, at least one published plan, and email
 * confirmation disabled for the test project (set E2E_LIVE=true).
 */
import { expect, test } from "@playwright/test";

const WEB_URL = process.env.WEB_URL ?? "http://localhost:3000";

test.describe("user booking flow", () => {
  test.skip(process.env.E2E_LIVE !== "true", "Requires live Supabase + a published plan (E2E_LIVE=true)");

  test("sign up, open a plan, pick dates, add to cart, send a request", async ({ page }) => {
    const email = `e2e-${Date.now()}@example.com`;
    const startDate = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

    await page.goto(`${WEB_URL}/signup`);
    await page.locator("#signup-name").fill("E2E Traveller");
    await page.locator("#signup-email").fill(email);
    await page.locator("#signup-password").fill("test-password-123");
    await page.locator("#signup-confirm").fill("test-password-123");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).not.toHaveURL(/\/signup/);

    await page.goto(`${WEB_URL}/`);
    const planLink = page.locator('a[href^="/plans/"]').first();
    await expect(planLink).toBeVisible();
    await planLink.click();
    await expect(page).toHaveURL(/\/plans\//);

    await page.locator("#plan-start-date").fill(startDate);
    await page.getByRole("button", { name: "Add to cart" }).click();
    await expect(page.getByText("Added to your cart.")).toBeVisible();

    await page.goto(`${WEB_URL}/cart`);
    const requestLink = page.getByRole("link", { name: "Send booking request" }).first();
    await expect(requestLink).toBeVisible();
    await requestLink.click();
    await expect(page).toHaveURL(/\/request\?item=/);

    await page.locator("#traveller-name-0").fill("E2E Traveller");
    await page.getByRole("button", { name: "Send booking request" }).click();
    await expect(page).toHaveURL(/\/requests\/[0-9a-f-]+/);
    await expect(page.getByRole("heading", { name: /Request/ })).toBeVisible();
    await expect(page.getByText("Status timeline")).toBeVisible();
  });
});
