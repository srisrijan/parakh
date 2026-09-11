import type { Config } from "tailwindcss";
import { fontFamilies, optionIdentities } from "@parakh/tokens";

const optionColor = (index: number) => optionIdentities[index]?.hue ?? "#000000";

export default {
  darkMode: ["class", '[data-theme="dark"]'],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "var(--parakh-bg-canvas)",
        surface: "var(--parakh-bg-surface)",
        subtle: "var(--parakh-bg-subtle)",
        overlay: "var(--parakh-bg-overlay)",
        border: {
          DEFAULT: "var(--parakh-border-default)",
          strong: "var(--parakh-border-strong)",
        },
        ink: {
          primary: "var(--parakh-text-primary)",
          secondary: "var(--parakh-text-secondary)",
          muted: "var(--parakh-text-muted)",
          onaccent: "var(--parakh-text-on-accent)",
        },
        accent: {
          DEFAULT: "var(--parakh-accent)",
          hover: "var(--parakh-accent-hover)",
        },
        live: "var(--parakh-live)",
        destructive: "var(--parakh-destructive)",
        success: "var(--parakh-success)",
        stage: {
          bg: "var(--parakh-stage-bg)",
          text: "var(--parakh-stage-text)",
          subtle: "var(--parakh-stage-subtle)",
        },
        option: {
          a: optionColor(0),
          b: optionColor(1),
          c: optionColor(2),
          d: optionColor(3),
        },
      },
      fontFamily: {
        display: fontFamilies.display.split(",").map((f) => f.trim()),
        body: fontFamilies.body.split(",").map((f) => f.trim()),
        code: fontFamilies.code.split(",").map((f) => f.trim()),
      },
      fontFeatureSettings: {
        tabular: '"tnum" 1',
      },
      keyframes: {
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "rise-in": { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "translateY(0)" } },
      },
      animation: {
        "fade-in": "fade-in 120ms ease-out",
        "rise-in": "rise-in 180ms ease-out",
      },
    },
  },
  plugins: [],
} satisfies Config;
