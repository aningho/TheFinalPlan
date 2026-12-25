/*
 * E2E (c): an admin signs in with email/password + TOTP, opens the newest
 * booking request and opens a prefilled supplier link. Requires E2E_LIVE=true
 * plus E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD and E2E_ADMIN_TOTP_SECRET (an admin
 * profile with TOTP already enrolled, role = 'admin').
 */
import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";

const ADMIN_URL = process.env.ADMIN_URL ?? "http://localhost:3001";

function base32Decode(input: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = input.replace(/=+$/, "").replace(/\s+/g, "").toUpperCase();
  let bits = "";
  for (const char of clean) {
    const index = alphabet.indexOf(char);
    if (index < 0) throw new Error("Invalid base32 TOTP secret");
    bits += index.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

function totpCode(secret: string, nowMs: number = Date.now()): string {
  const key = base32Decode(secret);
  const counter = Math.floor(nowMs / 30_000);
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", key).update(buffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

test.describe("admin request flow", () => {
  test.skip(
    process.env.E2E_LIVE !== "true" ||
      !process.env.E2E_ADMIN_EMAIL ||
      !process.env.E2E_ADMIN_PASSWORD ||
      !process.env.E2E_ADMIN_TOTP_SECRET,
    "Requires E2E_LIVE=true and admin email/password/TOTP secret",
  );

  test("admin sees a request and opens a prefilled supplier link", async ({ page }) => {
    await page.goto(`${ADMIN_URL}/login`);
    await page.locator("#admin-email").fill(process.env.E2E_ADMIN_EMAIL ?? "");
    await page.locator("#admin-password").fill(process.env.E2E_ADMIN_PASSWORD ?? "");
    await page.getByRole("button", { name: "Sign in" }).click();

    await page.waitForURL((url) => !url.pathname.startsWith("/login"));
    if (new URL(page.url()).pathname.startsWith("/mfa")) {
      await expect(page.locator("#mfa-code")).toBeVisible();
      await page.locator("#mfa-code").fill(totpCode(process.env.E2E_ADMIN_TOTP_SECRET ?? ""));
      await page.getByRole("button", { name: "Verify and continue" }).click();
      await page.waitForURL((url) => url.pathname === "/");
    }

    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await page.goto(`${ADMIN_URL}/requests`);
    const firstRequest = page.locator('table a[href^="/requests/"]').first();
    await expect(firstRequest).toBeVisible();
    await firstRequest.click();
    await expect(page).toHaveURL(/\/requests\/[0-9a-f-]+/);
    await expect(page.getByRole("heading", { name: /Request/ })).toBeVisible();

    const prefilled = page.getByRole("link", { name: "Open prefilled page" }).first();
    await expect(prefilled).toBeVisible();
    const href = await prefilled.getAttribute("href");
    expect(href).toMatch(/^https:\/\//);
    expect(href).not.toMatch(/[{}]/);
  });
});
