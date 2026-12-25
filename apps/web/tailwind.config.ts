import type { Config } from "tailwindcss";
import preset from "@tripbroker/ui/tailwind-preset";

export default {
  content: [
    "./src/**/*.{ts,tsx}",
    "../../packages/ui/src/**/*.{ts,tsx}",
    "../../packages/core/src/**/*.{ts,tsx}",
  ],
  presets: [preset],
} satisfies Config;
