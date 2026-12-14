// Runs SQL against the made-up farm stand database, in the visitor's browser.
// The database lives in a background worker (public/farmstand-worker.js): real
// SQLite, loaded the first time it is needed.

export type QueryResult = {
  columns: string[];
  rows: (string | number | null)[][];
  /** Rows the query produced; `rows` holds at most MAX_ROWS of them. */
  total: number;
  ms: number;
};

const MAX_ROWS = 200;
const TIME_LIMIT_MS = 3000;

type Reply = { id: number; ok: boolean; error?: string } & Partial<QueryResult>;

let worker: Worker | null = null;
let ready: Promise<void> | null = null;
let lastId = 0;
const waiting = new Map<number, { resolve: (reply: Reply) => void; reject: (error: Error) => void }>();

function send(message: object): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const id = (lastId += 1);
    waiting.set(id, { resolve, reject });
    worker?.postMessage({ ...message, id });
  });
}

function stop(reason: string) {
  worker?.terminate();
  worker = null;
  ready = null;
  for (const request of waiting.values()) request.reject(new Error(reason));
  waiting.clear();
}

/** Load SQLite and fill the database. Safe to call early and often. */
export function startEngine(): Promise<void> {
  ready ??= (async () => {
    worker = new Worker("/farmstand-worker.js");
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      const request = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.ok) request?.resolve(data);
      else request?.reject(new Error(`SQLite said: ${data.error}`));
    };
    worker.onerror = () => stop("The database didn't load.");
    const { farmstandSetupSql } = await import("@/lib/farmstand-data");
    await send({ setup: farmstandSetupSql() });
  })();
  ready.catch(() => stop("The database didn't load."));
  return ready;
}

export async function runSql(sql: string): Promise<QueryResult> {
  await startEngine();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooSlow = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("The query ran for more than 3 seconds, so it was stopped."));
      // A worker can't be interrupted, only replaced; the next query starts a fresh one.
      stop("stopped");
    }, TIME_LIMIT_MS);
  });
  try {
    const reply = await Promise.race([send({ sql, maxRows: MAX_ROWS }), tooSlow]);
    return {
      columns: reply.columns ?? [],
      rows: reply.rows ?? [],
      total: reply.total ?? 0,
      ms: reply.ms ?? 0,
    };
  } finally {
    clearTimeout(timer);
  }
}
