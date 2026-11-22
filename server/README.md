# Tri Coast OS — Stage 1 local server

A local stand-in for the Base44 backend, so the existing React front end runs on
this PC against PostgreSQL with no Base44: log in, dashboard, leads, quote editor,
and the real backend functions in `base44/functions`.

It is a **development tool**. It listens on 127.0.0.1 only, uses synthetic data,
does not enforce the entity access rules (RLS), and never sends anything to the
outside world.

## Quick start

1. **Start Postgres** (portable install under `tools\pgsql`):
   `C:\Users\Home\Documents\tricoast\tools\start-postgres.cmd`
   (`stop-postgres.cmd` stops it). `repo/.env.local` must contain `DATABASE_URL`
   (it is git-ignored; never commit or paste it).
2. **Create the tables**: `npm run db:migrate` (safe to run again).
3. **Load synthetic data**: `npm run db:seed`
   (`npm run db:seed -- --reset` deletes every record and seeds again).
4. **Run**: `npm run dev:local` — starts the API on http://127.0.0.1:8787, then
   Vite on http://127.0.0.1:5173 pointed at it. Ctrl+C stops both.
   (`npm run server` starts the API alone.)
5. **Log in** at http://127.0.0.1:5173 with any seeded email and the dev
   password: the `DEV_LOGIN_PASSWORD` line in `repo/.env.local`. The server
   generates it there the first time it starts if it is missing (and
   `DEV_SESSION_SECRET` for signing sessions). It is never printed.

Seeded users (all `@example.com`): `admin`, `sales.manager`, `rep1`, `rep2`
(role `user` = sales rep), `finance`, `contract.admin`, `scheduling`, `pm`,
`senior.pm`, `ops.manager`, `data.admin`, `po.orderer`, `subcontractor`,
`contractor`. Also 4 stores, 54 catalog services, 10 leads, 6 quotes (New,
Pending, Sent, Sold, Sold Paid in Full, Cancelled) with service and material
lines, and QuoteReport rows (40/40/20 payments on the two sold quotes). Every
name, email (`@example.com`), phone (555) and address ("Test Street",
X0X 0X0) is fake.

To check it end to end in a browser (Playwright + installed Edge), with
`dev:local` running:

```
node server/scripts/verifyLocal.mjs rep1@example.com dashboard,leads,quote,edit <quoteId> "Test debris disposal bin" 3
```

Screenshots go to `.local-verify/` (git-ignored); the script prints PASS when the
changed quantity is in Postgres. `db:seed` prints the quote ids.

## Configuration (`repo/.env.local`, or environment variables)

| Key | Meaning |
|---|---|
| `DATABASE_URL` | Postgres connection (required) |
| `DEV_LOGIN_PASSWORD` | shared dev password for every seeded user (generated if absent) |
| `DEV_SESSION_SECRET` | HMAC key for session tokens (generated if absent) |
| `PORT` | API port (default 8787) |
| `DB_SCHEMA` | Postgres schema (default `public`) |
| `LOCAL_STRICT_AUTH=1` | refuse harness-style `fake-user-token:<id>` tokens |
| `LOCAL_ALLOW_ANON_ENTITIES=1` | let signed-out callers use entity endpoints (off by default) |
| `LOG_REQUESTS=0` | quieter console |
| `B44_SECRET_<NAME>` | a secret the backend functions read as `<NAME>` (none are needed for the seeded flows) |
| `LOCAL_WORKFLOWS=1` | reserved for the workflow runner (not implemented; see below) |

`dev:local` sets `VITE_BASE44_APP_ID=local` and
`VITE_BASE44_APP_BASE_URL=http://127.0.0.1:8787` in the Vite process only; no
file is written. The `@base44/vite-plugin` then proxies `/api/apps` and
`/api/app-logs` to the server, and `vite.config.js` adds a WebSocket proxy for
`/ws-user-apps` (realtime) only when the app id is `local`. `npm run dev`,
`npm run build` and Base44 deploys are unchanged. No `src/` code was changed.

## Architecture

```
browser (React app, @base44/sdk 0.8.63)
   │  /api/apps/...  (Vite proxy)          /ws-user-apps (Vite ws proxy)
   ▼                                        ▼
server/app.js  node:http router ─────── server/realtime.js (minimal Socket.IO)
   │  auth: server/auth.js (dev login, HMAC tokens)
   │  entities / auth.me / integrations ─► platform client (server/platform/fakeBase44.js)
   │  functions/<name> ─► server/runtime/functions.js ─► base44/functions/<name>/entry.ts
   │                          (module hooks map npm:@base44/sdk, base44:runtime, npm:*)
   │                          functions' own createClientFromRequest ─► same platform client
   ▼
store (server/store/postgresStore.js) ─► Postgres: records(entity, id, data jsonb, ...)
dev_outbox table ◄─ every email / SMS / AI prompt / upload / blocked HTTP request
```

- **One platform for tests and server.** The in-process Base44 emulation that
  the backend test harness uses (`tests/harness`) now lives in
  `server/platform` and `server/store`; `tests/harness/*.js` re-export it, so
  harness tests and the server share one definition of entity semantics.
  New platform options (all off by default for tests): `maxLog`,
  `resolveToken`, `allowFakeTokens`, `defaultFunctionHandler: 'real'`,
  `entityDefaults`; new entity methods `aggregate()` and `upsert()`.
- **Store.** `postgresStore.js` implements the `memoryStore.js` interface
  (find/get/insert/patch/replace/remove/count/dump/entityNames). One table,
  `records(entity, id, seq, data jsonb, created_date, updated_date, created_by)`,
  PK (entity, id), index on (entity, seq), GIN on data; the typed columns are kept
  in sync by a trigger. `sqlQuery.js` compiles queries to SQL (equality incl.
  null/array semantics, `$eq $ne $in $nin $gt $gte $lt $lte $exists`,
  `$and $or $nor`, dotted paths, sort/limit/skip). Anything else (`$regex`,
  `$all`, `$size`, `$not`, `$elemMatch`, odd value types) falls back to loading
  the entity and filtering with `query.js`, so results are identical. Known,
  documented differences only on mixed-type data (see the top of
  `sqlQuery.js`); `dump()`/`entityNames()` are async.
- **Functions** run in the server process: each `entry.ts` is imported once
  (TypeScript stripped by esbuild in a Node module hook), its `Deno.serve`
  handler captured by the Deno shim, and called with a Request carrying the
  caller's `Authorization` header — so `createClientFromRequest` inside the
  function resolves the same user, and `asServiceRole` writes go to the same
  Postgres store. `functions.invoke` from a function runs the real target
  function as the same caller. `waitUntil` work continues after the response.
- **Schema defaults** from `base44/entities/*.jsonc` are applied on create (as
  the platform does). Server-managed fields (`id`, `created_date`,
  `updated_date`, `created_by`, `created_by_id`) are set by the server.
- **Migrations** in `server/db/migrations/NNN_*.sql`, applied once per schema
  (`schema_migrations` table), each in a transaction.

### Endpoints implemented (SDK 0.8.63 shapes)

- `GET /api/apps/public/prod/public-settings/by-id/:id` — startup settings
- `POST /api/apps/:app/auth/login`, `GET|PUT /api/apps/:app/entities/User/me`,
  `GET /api/apps/auth/logout`, `GET /login` (redirects back to the app, loopback only)
- entities: `GET /entities/:E` (q, sort, limit, skip, fields), `GET /entities/:E/v2/list`
  (cursor paging, distinct), `GET /entities/:E/count`, `GET|PUT|DELETE /entities/:E/:id`,
  `POST /entities/:E`, `POST|PUT /entities/:E/bulk`, `PATCH /entities/:E/update-many`,
  `DELETE /entities/:E` (deleteMany), `POST /entities/:E/aggregate`, `POST /entities/:E/upsert`
- `POST /api/apps/:app/functions/:name` (JSON or multipart)
- `POST /api/apps/:app/integration-endpoints/Core/:endpoint` (JSON or multipart)
- `GET /api/apps/:app/files/:id/:name` — locally stored uploads
- analytics / app-logs beacons (accepted, discarded); invite-user (recorded)
- realtime: `/ws-user-apps/socket.io/` — `entities.X.subscribe()` gets
  create/update/delete events for every write
- `GET /health`

## What is stubbed (recorded in `dev_outbox`, nothing sent)

- `Core.SendEmail`, `Core.SendSMS`: recorded, reply `{ success: true, delivered: false }`.
- `Core.InvokeLLM`: recorded; reply is a placeholder sentence, or `{}` when a JSON
  schema is requested. `GenerateImage`: 1×1 PNG. `ExtractDataFromUploadedFile`: `status: 'error'`.
- `Core.UploadFile` / `UploadPublicFile` / `UploadPrivateFile`: saved under
  `repo/.local-uploads/` (git-ignored) and served by the server;
  `CreateFileSignedUrl` maps `local-private://` URIs back to them. Private files
  are served without a login check.
- **All outbound HTTP** from the server process (Resend, Vapi, Stripe, DocRaptor,
  Microsoft Graph, S3, Home Depot, OpenStreetMap, …) is blocked: the attempt is
  recorded (`kind = 'fetch'`) and answered with a fake success
  (`server/platform/fetchStub.js`). Only 127.0.0.1/localhost is reachable.
- npm packages the functions import (`resend`, `stripe`, `qrcode`, `cheerio`,
  `aws4fetch`, `spark-md5`) are the harness stubs; others (e.g. `xlsx`) are the
  installed packages.
- Connectors (Outlook, SharePoint, …) return fake tokens; the HTTP calls made
  with them are blocked as above. Agents, actors, payments: 501.
- Register, OTP, password reset/change: refused (400). Use the dev password.

Read the outbox with SQL, e.g.
`SELECT id, created_at, kind, name, actor FROM dev_outbox ORDER BY id DESC LIMIT 20;`

## Not done yet

- **RLS / access rules**: the `rls` blocks in `base44/entities/*.jsonc` are not
  enforced — any signed-in user can read and write every entity (the hook is
  `server/rls.js`; the server logs a TODO at start). Signed-out callers get 401 on
  entity endpoints. Do not expose this server beyond 127.0.0.1.
- **Real auth**: one shared dev password, no per-user passwords, MFA, lockout or
  invitations.
- **Workflows / automations**: the 81 workflows in `base44/workflows` (entity
  events and schedules) are **not run**. `LOCAL_WORKFLOWS=1` only logs that.
- **Real email/SMS/AI/file storage (S3)**, Stripe, Vapi, connectors.
- Realtime covers entity subscriptions only (no agent conversation streams, no
  polling transport).
- `functions.fetch()` paths (`/api/functions/...`) and entity `import` (501).
- Performance: some queries fall back to loading a whole entity; fine for dev
  data volumes, not for production volumes.

## Tests

- `tests/server/store.test.js` — one behavioural suite run against the memory
  store and the Postgres store; expected results always come from `query.js`.
- `tests/server/api.test.js` — the server in-process on a random port, driven
  through the real `@base44/sdk` client (auth, entities, functions, integrations,
  outbox, network guard, realtime).
- Postgres tests use database `tricoast_test` (created on first use) and a fresh
  schema per test file, dropped afterwards; they skip when `DATABASE_URL` is unset
  or Postgres is not reachable. They never touch `tricoast_dev`.
