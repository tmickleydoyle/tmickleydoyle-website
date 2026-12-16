# tmickleydoyle.vercel.app

My personal site: a terminal-style page, with a playground at the bottom where
visitors can try two things I've built.

- **ghost-typer** autocompletes the question as you type. The model is
  downloaded from Hugging Face and runs in the browser tab.
- **A small analytics agent** answers the question. A hosted model is given
  three tools (`list_tables`, `sample_rows`, `run_sql`), works out a query
  against a made-up farm stand database, and reports back with a sentence and a
  chart or table. Each tool call is printed as it happens.

The **learning autocomplete** section shows a recording (`public/demos/`)
instead of a live demo: that model runs as a Python server with a training step,
which this site doesn't host.

## Run it

Needs Node 26 (see `.nvmrc`).

```bash
npm install
cp .env.example .env.local   # optional: add keys to switch the agent on
npm run dev                  # http://localhost:3000
```

Without API keys the page still works: ghost-typer autocompletes, and the three
example questions run on SQL that ships with the page.

| Variable | What it does |
| --- | --- |
| `OLLAMA_API_KEY` | Switches the agent on. Used first. |
| `DEEPSEEK_API_KEY` | Used when Ollama is out of credits or failing. |
| `OLLAMA_MODEL`, `DEEPSEEK_MODEL` | Optional. Defaults: `gpt-oss:120b`, `deepseek-flash`. |

Keys are read only on the server. The page learns one thing at build time,
whether any key is set, so after changing keys in Vercel, redeploy.

## Checks

```bash
npm run lint
npm run typecheck
npm test          # unit tests: no network, no keys, same result every run
npm run build
npm run eval      # asks a real model real questions; needs keys, costs about a cent
```

- **Unit tests** (`tests/`) cover the report rules, the made-up data, the tools,
  the agent loop (with a scripted model and the real database), the server's
  checks on incoming conversations, and provider retry and fallback (with the
  network stubbed).
- **Evals** (`evals/`) run about twenty questions through the real loop with a
  real model. Each has a check that the database itself can decide: a row
  count, a value from a reference query, or something the answer must or must
  not say. `EVAL_PROVIDER=deepseek npm run eval` runs them against the fallback.

When the agent gives a poor answer, add the question to `evals/cases.ts` first,
watch it fail, then fix the prompt or the harness.

## How the agent is put together

```
browser                                        server
-------                                        ------
components/playground.tsx   the terminal UI
lib/agent.ts                the loop  ------>  app/api/agent/route.ts   one model turn per request
lib/agent-tools.ts          the tools          lib/agent-server.ts      prompt, providers, checks
lib/sql-engine.ts           SQLite in a worker
lib/farmstand-data.ts       the made-up rows
lib/report.ts               chart, table or number
```

- The loop: ask the model, run the tools it asks for, tell it what came back,
  repeat, for at most six turns. On the last turn the model is given no tools,
  so it has to answer.
- The tools run in the visitor's tab against a read-only database that exists
  only there. The server never executes anything a model wrote. A query that
  runs past three seconds is stopped.
- A failed query goes back to the model with SQLite's error and the real column
  names, and it usually fixes its own mistake. A repeated call isn't run twice.
- The server adds the system prompt and the tool list itself and checks every
  message it is sent, so the endpoint can't be used as a general chat service.
- A provider that fails is retried once, then the next one is tried.

`lib/ghost-typer` is vendored from
[ghost-typer](https://github.com/tmickleydoyle/ghost-typer) and kept unchanged.
