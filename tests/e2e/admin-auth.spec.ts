/*
 * E2E (a): an admin visitor without a session/MFA can never open admin pages;
 * every guarded path redirects to the admin login. Runs without live Supabase.
 */
import { expect, test } from "@playwright/test";

const ADMIN_URL = process.env.ADMIN_URL ?? "http://localhost:3001";

test("admin without a session or MFA cannot open admin pages", async ({ page }) => {
  await page.goto(`${ADMIN_URL}/`);
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { name: "Owner sign in" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toHaveCount(0);

  await page.goto(`${ADMIN_URL}/settings`);
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByLabel("Email")).toBeVisible();

  await page.goto(`${ADMIN_URL}/plans`);
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { name: "Owner sign in" })).toBeVisible();
});
