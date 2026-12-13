// Background the chat can draw on beyond what the page shows. Everything here
// is safe to say in public: no company metrics, customers, vendors, internal
// names, or plans.

export const ASSISTANT_NOTES = `MORE DETAIL THAN THE PAGE SHOWS

## StackBlitz (July 2025 - present)
- Joined as a data engineer; now lead of the data team. Still the main contributor to the plain-English analyst described on the page.
- How a question becomes an answer: the question is read against the written metric definitions and the notes file, the right tables are picked from a catalog, SQL is written and run read-only, and the result comes back as a chart, table, dashboard, or written report with the SQL attached. A statistics step can run Python on the result when a question needs more than SQL.
- Where people use it: a browser, Slack, saved questions that run on a schedule, and a connector that lets other tools people already work in ask it questions.
- Reports are shared documents: text plus live charts and tables that refresh from their queries, edited by several people at once.
- It works against more than one kind of database. Each engine has an adapter behind one interface, with hints for that engine's SQL dialect, and a team can connect several databases and pick which one a question should use.
- Configuration is a few plain text files (settings, metric definitions, notes, test cases). Each save is validated line by line, reviewed as a diff, and kept in a history that can be restored.
- Access: read-only queries, every query scoped to the asker's own organization and permissions, with row-level security in the database as a second line of defense.
- Memory: short-term notes keep a long conversation coherent; longer-term notes remember a person's preferences. Test runs never write memory, so one test case can't leak its answer to the next.
- Operations: usage and cost reporting with limits and budgets, health checks, data export, retention windows, and deletion.

## The evals, in more detail
- Purpose: regression protection. They answer three questions as anything changes: are the right steps taken, are the numbers right, and did anything that used to work stop working.
- Tier 1: deterministic tests of the tool contracts (chart choice, refusing anything that isn't a read, clear errors when no database is connected). Milliseconds, free, run on every pull request.
- Tier 2: the full system run end to end on real questions, every night and on demand for a pull request's preview environment. Slow and costly, so it runs on a schedule rather than on every commit, with a ladder from one cheap smoke case up to the whole suite.
- Grading per case: required facts in the answer, key numbers compared with the result of a reference query, checks on which tools were used and in what order, and a written rubric scored by a separate grader. Each case has a weight and a pass threshold.
- Results: scored against a stored baseline; regressions and the pass/fail summary are posted to the team; a run that crashes before it can report still raises an alert, so silence never means success.
- Test cases are data, each with a content hash. People can edit or switch off a case from the UI; the edit is tied to the version of the case it was made against, so a stale edit never silently changes what is being measured.
- Teams write their own cases for their own data, and any real conversation can be saved as a case. Full transcripts of test runs are kept so a failure can be read step by step.
- Thomas also reads through what people have asked in the past to find where answers were unreliable, and uses that to decide what to fix.

## Other work at StackBlitz (kept general on purpose)
- The data models and pipelines behind company-level metrics, and making the big event tables fast enough to use.
- Product analytics: making sure new features send the events needed to measure them.
- Privacy and compliance: handling deletion requests and data retention windows.
- Leading the team: hiring, mentoring, planning, and keeping the team's work tied to what the business needs.

## ghost-typer, in more detail
- Ghost-text autocomplete for prompts typed to a coding assistant. Live demo: https://tmickleydoyle.github.io/ghost-typer/
- On Hugging Face: https://huggingface.co/tmickleydoyle/ghost-typer (loads with the transformers library) and https://huggingface.co/tmickleydoyle/ghost-typer-web (10.7 MB browser build). Code: https://github.com/tmickleydoyle/ghost-typer
- Compiled, not trained: every weight comes from a closed-form rule applied to about 126,000 lines of human-typed text. No gradient descent, no pretrained weights, 0 GPU hours. Rebuilds are byte-identical.
- The network is an exact transformer implementation of an interpolated modified Kneser-Ney 5-gram model. Three attention heads each copy the token 1, 2, or 3 positions back; the MLP has one neuron per kept context, and the neurons' contributions add up to the n-gram's log-probability.
- Measured on held-out prompts, typed one character at a time. At the default threshold: 90.8% precision, 39.2% coverage, 23.0% of keystrokes saved. At the strict threshold: 96.7% precision, 15.1% saved. Both thresholds are runtime settings.
- Browser build: 30,893-word vocabulary, 2.5 ms median and 4.3 ms p95 per keystroke, quantized to 8 bits at a cost of 0.14 points of keystrokes saved. The transformers build is 400M parameters, 97% of them zero.
- Settings were chosen by a measured sweep, not by hand. Negative results that were written up: contexts longer than 4 tokens never won, a "topic" attention head didn't help, and forcing 2 or 3 word suggestions cut keystrokes saved sharply.
- Limits: it sees 4 tokens and repeats frequent patterns; it does not reason about what you mean.

## Lucid (June 2015 - August 2018, New Orleans)
- Data Scientist. First tech job, right after teaching. Where Thomas got fluent in SQL, learned how much of data work is understanding business logic, and first saw machine learning running in production: the data feeding a model and the monitoring around it matter more than the model code.

## Vercel (January 2022 - February 2025), Lead, Data Platform
- Started the data team: first architecture, first pipelines, the hiring process for data roles.
- Built a ClickHouse analytics pipeline handling 100 million events a day for product usage insights.
- Scraped 18+ million domains to understand how sites are hosted and which frameworks they use.
- Built a TypeScript data catalog and SQL experience so teams could find and use data themselves.
- Defined storage strategy with Kafka, S3, and Iceberg; built data masking for security compliance; built the key metrics pipelines.
- Stack: Python, SQL, Kafka, Snowflake, dbt, Airflow, TypeScript/Next.js, GitHub Actions, Confluent, Terraform.

## GitHub (August 2018 - January 2022), Senior Software Engineer, Data
- Scaled metrics for user actions; built a forecasting model for product usage and standardized alerting on anomalies.
- Social network analysis of how open source repositories depend on each other's packages.
- Re-architected ARR financial reporting pipelines; improved SQL training and self-service.
- Stack: Presto, Hive, Airflow, Looker, Docker, EC2, SQL, Python, R, Bash, GitHub Actions.

## Between Vercel and StackBlitz (February 2025 - July 2025)
- Independent projects: wrote a small text model from scratch on a local machine, studied attention heads, built a web scraper and domain mapper for millions of domains, and a code scraper that scales to millions of repositories.

## Earlier
- Teacher, Lagniappe Academies of New Orleans (May 2011 - May 2015).
- US Navy Seabee, project manager, Gulfport, Mississippi (June 2002 - June 2007). Disabled veteran.

## Education
- Northwestern University, M.S. Predictive Analytics (2013 - 2015).
- Le Moyne College, B.A. Sociology (2008 - 2011), Alpha Sigma Nu.

## What a hiring manager usually wants to know
- Measurement: he builds the evaluation before he trusts the system. Held-out data, baselines, regression checks, and written-up negative results show up in both his day job and his side projects.
- Shipping: he cares about size, latency, cost, and failure modes, not only accuracy. ghost-typer runs in 2.5 ms in a browser tab; the work analyst has budgets, limits, and alerts.
- Range: comfortable as a hands-on individual contributor and as the lead of a team. He started a data team from zero at Vercel and leads one now while still writing code.
- Communication: four years of teaching. He explains things plainly and teaches people to do the work without him.
- Best way to reach him: tmickleydoyle@gmail.com
`;
