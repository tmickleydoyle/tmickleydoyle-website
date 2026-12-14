import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The evals ask a real model real questions, so they need API keys, take a
// minute, and cost about a cent. Run them with `npm run eval`.
const root = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig({
  root,
  resolve: { alias: { "@": root } },
  test: {
    include: ["evals/**/*.eval.ts"],
    environment: "node",
    testTimeout: 120_000,
    // One file, a few questions at a time: quick without tripping rate limits.
    fileParallelism: false,
    maxConcurrency: 4,
  },
});
