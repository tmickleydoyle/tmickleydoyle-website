import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests: no network, no API keys, same result every run. The evals, which
// do call a model, have their own config in evals/.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
