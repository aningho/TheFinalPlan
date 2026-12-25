/*
 * Shared Tailwind preset for both apps. Colours are CSS variables defined in
 * packages/ui/src/styles/tokens.css, so the palette lives in one place.
 */
import type { Config } from "tailwindcss";

const preset = {
  theme: {
    extend: {
      colors: {
        background: "var(--color-bg)",
        surface: "var(--color-surface)",
        primary: {
          DEFAULT: "var(--color-teal)",
          hover: "var(--color-teal-dark)",
          soft: "var(--color-teal-soft)",
          foreground: "var(--color-on-primary)",
        },
        accent: {
          DEFAULT: "var(--color-amber)",
          soft: "var(--color-amber-soft)",
          ink: "var(--color-amber-ink)",
        },
        luxury: {
          DEFAULT: "var(--color-navy)",
          soft: "var(--color-navy-soft)",
          gold: "var(--color-gold)",
          "gold-soft": "var(--color-gold-soft)",
        },
        ink: "var(--color-ink)",
        muted: "var(--color-muted)",
        line: "var(--color-border)",
        success: {
          DEFAULT: "var(--color-success)",
          soft: "var(--color-success-soft)",
        },
        danger: {
          DEFAULT: "var(--color-danger)",
          soft: "var(--color-danger-soft)",
        },
        "source-live": {
          DEFAULT: "var(--color-live)",
          soft: "var(--color-live-soft)",
        },
        "source-web": {
          DEFAULT: "var(--color-web)",
          soft: "var(--color-web-soft)",
        },
        "source-estimate": {
          DEFAULT: "var(--color-estimate)",
          soft: "var(--color-estimate-soft)",
        },
      },
      fontFamily: {
        heading: ["var(--font-fraunces)", "Georgia", "serif"],
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
      },
      borderRadius: {
        card: "var(--radius-card)",
        pill: "999px",
      },
      minHeight: {
        touch: "var(--touch-min)",
      },
      minWidth: {
        touch: "var(--touch-min)",
      },
    },
  },
} satisfies Omit<Config, "content">;

export default preset;
