// Copies SQLite's browser build out of node_modules so the site serves it
// itself (public/sqljs/) instead of loading it from someone else's CDN.

import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("public/sqljs", { recursive: true });
for (const file of ["sql-wasm.js", "sql-wasm.wasm"]) {
  copyFileSync(`node_modules/sql.js/dist/${file}`, `public/sqljs/${file}`);
}
