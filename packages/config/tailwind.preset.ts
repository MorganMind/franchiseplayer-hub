import type { Config } from "tailwindcss";

const preset: Partial<Config> = {
  theme: {
    extend: {
      colors: {
        fp: {
          bg: "var(--fp-bg)",
          panel: "var(--fp-panel)",
          gold: "var(--fp-gold)",
          "gold-bright": "var(--fp-gold-bright)",
          "gold-pale": "var(--fp-gold-pale)",
          "gold-muted": "var(--fp-gold-muted)",
          txt: "var(--fp-txt)",
          muted: "var(--fp-txt-muted)",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "Inter", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "JetBrains Mono", "monospace"],
      },
    },
  },
};

export default preset;