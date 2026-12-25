/*
 * Passport encryption round-trip and tamper tests.
 */
import { describe, expect, it } from "vitest";
import { decryptPassport, encryptPassport } from "../src/crypto/passport";

describe("passport encryption", () => {
  const secret = "test-encryption-key-for-unit-tests";

  it("round-trips a passport number with a random IV", async () => {
    const first = await encryptPassport("X1234567", secret);
    const second = await encryptPassport("X1234567", secret);
    expect(first).toMatch(/^v1:/);
    expect(first).not.toBe(second);
    expect(await decryptPassport(first, secret)).toBe("X1234567");
  });

  it("fails with the wrong key or tampered payload", async () => {
    const encrypted = await encryptPassport("X1234567", secret);
    await expect(decryptPassport(encrypted, "another-secret-key")).rejects.toThrow();
    await expect(decryptPassport(`${encrypted}tampered`, secret)).rejects.toThrow();
    await expect(encryptPassport("   ", secret)).rejects.toThrow();
    await expect(encryptPassport("X1", "short")).rejects.toThrow();
  });
});
