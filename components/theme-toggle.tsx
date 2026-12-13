"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";

const THEMES = ["light", "dark", "system"] as const;

const subscribe = () => () => {};

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  // The saved choice is only known in the browser; mark nothing as selected
  // until then so the server and client render the same thing.
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);

  return (
    <div role="radiogroup" aria-label="Color theme" className="ml-auto flex gap-1 text-xs">
      {THEMES.map((value) => {
        const selected = mounted && theme === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => setTheme(value)}
            className={`rounded px-1.5 py-0.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-term-link ${
              selected
                ? "bg-term-bg text-term-accent"
                : "text-term-muted hover:text-term-strong"
            }`}
          >
            {value}
          </button>
        );
      })}
    </div>
  );
}
