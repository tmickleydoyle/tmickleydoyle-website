/* global importScripts, initSqlJs */
// Runs SQL for the playground against a throwaway SQLite database, off the
// main thread, so a slow query can't freeze the page and can be stopped.
// Driven by lib/sql-engine.ts.

importScripts("/sqljs/sql-wasm.js");

const sqlite = initSqlJs({ locateFile: (file) => "/sqljs/" + file });
let db;

self.onmessage = async ({ data }) => {
  try {
    const SQL = await sqlite;
    if (data.setup) {
      db = new SQL.Database();
      db.run(data.setup);
      // From here on the database only answers questions.
      db.run("PRAGMA query_only = ON");
      self.postMessage({ id: data.id, ok: true });
      return;
    }

    const started = performance.now();
    const statement = db.prepare(data.sql);
    const columns = statement.getColumnNames();
    const rows = [];
    let total = 0;
    while (statement.step()) {
      total += 1;
      if (rows.length < data.maxRows) rows.push(statement.get());
    }
    statement.free();
    self.postMessage({ id: data.id, ok: true, columns, rows, total, ms: performance.now() - started });
  } catch (error) {
    self.postMessage({ id: data.id, ok: false, error: String((error && error.message) || error) });
  }
};
