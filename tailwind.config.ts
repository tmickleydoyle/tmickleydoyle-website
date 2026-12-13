import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        term: {
          page: "var(--term-page)",
          bg: "var(--term-bg)",
          chrome: "var(--term-chrome)",
          border: "var(--term-border)",
          prompt: "var(--term-prompt)",
          text: "var(--term-text)",
          strong: "var(--term-strong)",
          accent: "var(--term-accent)",
          link: "var(--term-link)",
          muted: "var(--term-muted)",
          faint: "var(--term-faint)",
        },
      },
      fontFamily: {
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
    },
  },
};

export default config;
