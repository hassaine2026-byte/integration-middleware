# Integration Middleware — Deltek to ADP Time-to-Payroll

The middle piece of a Deltek-to-ADP time-to-payroll REST API integration.
It reads approved time from Deltek, maps each pay type to the matching ADP
paycode, resolves each Deltek employee to an ADP associate ID, and posts the
lines to ADP payroll. It keeps a step-by-step log of every sync run, so a
failed line can be fixed and re-sent on its own.

This app proves API integration skills: designing the integration, bearer
token auth, paycode mapping, error handling with 400/500 responses, and
testing with Postman.

## What it does

- **Dashboard** — pipeline counts from the last run (WAITING / IN ADP /
  FAILED LAST RUN) and the last run summary. Before any run it shows no
  time entries at all: hours live only in Deltek until a sync runs, and
  entries appear in this app only inside a run record.
- **Connections** — Deltek and ADP base URLs plus logins, stored in the
  database. The sync calls the real URLs from settings, never a local copy.
- **Paycode mapping** — editable Deltek pay type to ADP paycode table.
- **Employee cross-reference** — editable Deltek ID to ADP associate ID
  table.
- **Run sync** — "Run sync now" with a step-by-step log, "Re-send failed
  lines only" (sent lines are never resent), failure simulation switches,
  and a reset button.
- **Guide** — the six sync steps and the five points where the ADP
  implementation consultant steps in.

## The six sync steps

1. Log in to Deltek, keep the token.
2. GET approved time entries from Deltek.
3. Resolve the ADP associate ID from the cross-reference. A missing link
   fails here with 400 `worker_not_found` and is never sent.
4. Map paycodes. An unmapped line fails here with 400 `paycode_unmapped`
   and is never sent.
5. Open or create the ADP batch (`POST /api/batches`).
6. POST the lines to ADP `/payroll/v1/time-entries`, record per-line
   results, then mark Deltek timesheets Sent / Part Sent.

Every log line shows the request and response with its status code, and
`start_time` / `end_time` travel with each line from Deltek to ADP.

## Error behavior

- **401 from Deltek** — the middleware logs in again once and retries once.
- **400 per line** — the exact error is logged and the run continues with
  the other lines.
- **409 duplicate** — a line is confirmed only when ADP holds identical
  content. Changed content is sent through the correction endpoint.
- **500 from ADP** — the run stops, lines stay WAITING, and every try is
  logged.
- The middleware never guesses a paycode or an associate ID.

## Run it locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. Then load the sample data:

```bash
curl -X POST http://localhost:3000/api/seed
```

## Build

```bash
npm install
npm run build
```

## Environment variables

| Variable | What it is |
| --- | --- |
| `DELTEK_BASE_URL` | Deltek app base URL (default for Connections) |
| `DELTEK_USER` / `DELTEK_PASS` | Deltek login (defaults for Connections) |
| `ADP_BASE_URL` | ADP app base URL (default for Connections) |
| `ADP_USER` / `ADP_PASS` | ADP login (defaults for Connections) |
| `BLOB_READ_WRITE_TOKEN` | Optional static Blob token; Vercel uses connected-store OIDC, local runs use memory by default |

## Data layer

`lib/db.ts` exposes one small interface, `readTable(name)` /
`writeTable(name, rows)`, with two backends behind it:

- **Private Blob backend** on Vercel with the connected store's OIDC identity,
  or locally with an explicit read/write token. Paths are
  `integration-middleware/tables/<name>.json`.
- **In-memory backend** for local practice by default.

Storage errors propagate on Vercel; no memory fallback is used.

## API endpoints

| Endpoint | What it does |
| --- | --- |
| `GET /api/health` | Liveness check |
| `GET/POST /api/settings` | Connection settings and failure switches |
| `GET/POST /api/mappings` | Paycode mappings (POST adds or updates one; DELETE removes one) |
| `GET/POST /api/xrefs` | Employee cross-references (POST adds or updates one; DELETE removes one) |
| `POST /api/sync/run` | Run a full sync |
| `POST /api/sync/resend-failed` | Send only the lines that failed in the last run (read from that run's own line results; sent lines are never resent) |
| `GET /api/sync/runs` | All runs, newest first |
| `GET /api/sync/runs/:id` | One run with its full log and per-line results |
| `POST /api/seed` | Load the sample data (idempotent, safe to run again) |
| `POST /api/reset` | Restore the middleware tables to the sample data. This only touches this app's tables; it does not touch Deltek or ADP |

## Sample data and the fix loop

The sample data ships with five paycode mappings (REG, OT, VAC, SICK, HOL),
four employee links (E-1001 to A-1001, E-1002 to A-1002, E-1003 to A-1003,
E-1005 to A-1005), and an empty run history. No time entries are seeded:
hours live only in Deltek, and this app fetches approved time from Deltek's
API live on every run. Entries exist here only inside a run's log and
per-line results. The pay period is Nov 30 to Dec 13, 2026.

With the Deltek and ADP apps running, the sample data produces this loop:

1. First sync sends 9 lines (Sarah Chen 5, Lena Fischer 4) and fails Tom
   Alvarez's 3 lines with `worker_not_found` (no ADP match for E-1004).
2. Add the link E-1004 to A-1004 and re-send failed only: the 3 lines now
   fail with `paycode_unmapped` (TRV has no mapping).
3. Add the mapping TRV to TRVL and re-send failed only: 3 sent, 0 failed.

## Deploy

Deployment uses `deploy.sh`. The Vercel project must already exist in the
Vercel dashboard under Hass Team, with the Blob store connected to it using OIDC (`BLOB_STORE_ID`).

```bash
./deploy.sh integration-middleware
```

The script takes the project name as its argument (default
`integration-middleware`), uploads the source files, then creates a
production deployment from them.

## Production storage configuration

This project uses its own private Vercel Blob store: **middleware-data**. Do not connect
other application projects to this store. Each app also prefixes its table
paths with `integration-middleware/tables/` as a second isolation boundary.

Vercel deployments always use persistent storage with the connected store's
`BLOB_STORE_ID` and OIDC identity (or an explicit `BLOB_READ_WRITE_TOKEN`).
Storage failures are reported instead of falling back to an empty memory store.
Private SDK reads bypass the cache; saves explicitly overwrite the table file.
Defaults are returned only for missing tables and never written during reads,
so a new server instance cannot overwrite a concurrent save. Local development
uses memory unless an explicit Blob read/write token is provided.

Table files use whole-table replacement. This practice project expects one
sync run at a time; concurrent writers need database transactions or ETag
conflict handling before this is used for production payroll.

## Tracking deliveries and corrections

The private `deliveries` table stores the destination URL, sourceRef, confirmed
payload (including mapped associate ID, paycode, hours, punches and pay period),
and confirmation time. A sync compares the current approved payload to this
receipt. Identical confirmed lines are skipped; changed lines are corrected
with `PUT /payroll/v1/time-entries/:sourceRef`. Run results show imported,
corrected or unchanged for each successful line.

For older imports without a receipt, the middleware reads the actual ADP line
first. Matching content creates a confirmed receipt; different content is
replaced in place using the previously read value as a conflict check. A 409
alone is never treated as successful delivery. A lost response is reconciled
on retry, so hours are not duplicated. Closed batches and conflicting edits
remain failures for payroll review. Employee/paycode mappings remain required.

Run `node tests/sync-corrections.cjs` with the `adp-payroll` repository checked
out beside this repository to exercise both apps' real handlers against
isolated test storage. It covers import, correction, unchanged retries,
legacy reconciliation, lost responses, validation and closed batches.
