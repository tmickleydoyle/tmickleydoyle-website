import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // lib/ghost-typer is vendored and kept identical to upstream; public/sqljs is
  // copied from node_modules at build time.
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "lib/ghost-typer/**", "public/sqljs/**"]),
]);
