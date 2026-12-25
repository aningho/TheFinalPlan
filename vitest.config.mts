import { defineConfig } from "vitest/config";

// Unit tests cover the pure engines and the fake-provider workflows only.
export default defineConfig({
  test: {
    environment: "node",
    include: [
      "packages/**/__tests__/**/*.test.ts",
      "apps/**/__tests__/**/*.test.ts",
      "tests/unit/**/*.test.ts",
    ],
  },
});
