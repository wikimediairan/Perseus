# Perseus Toolforge Backend

Backend for the Perseus Wikipedia gadget, designed for **Wikimedia Toolforge**
(Node.js web service + a separate continuous worker + MariaDB).

This app implements the backend contract implied by
[`apps/gadget/product-specification.md.md`](../gadget/product-specification.md.md)
with explicit recovery options described below.

> **Scope boundary:** this service produces **unreviewed wikitext** and returns
> it as JSON or as `article.wiki`. It has no preview, editor, review workflow,
> draft save, article creation, or publishing endpoint. Human review happens
> outside Perseus.

## Why this shape

- **Toolforge-native:** one Node web service for HTTP, one continuous worker for
  long jobs, MariaDB for durable state. No Cloudflare Workers/D1 dependency.
- **Survives tab close:** the API only creates and reads jobs; the worker owns
  translation, retries, validation, merge, and wikitext generation.
- **One active job per account:** enforced by a MariaDB generated column and a
  unique index, not just by application code.
- **Perseus Core remains the engine:** `@perseus/core` is bundled into the
  worker from this monorepo. Core owns section selection, reference
  dependencies and segment validation. The worker persists accepted segments.
- **Output quality** is independent of execution status. Inspect `outputQuality`
  before describing a completed result as a full translation.

## Architecture

```
gadget (source wiki)
  │  OAuth popup + bearer token
  ▼
API (Toolforge webservice) ──────► MariaDB
  │  create/read/cancel/retry          ▲
  │  events + output                   │
  ▼                                    │
Worker (Toolforge continuous job) ─────┘
  │
  ├─ Wikimedia REST/API (source article, Parsoid HTML, Wikidata)
  ├─ @perseus/core (IR, placeholders, chunks, merge, generation)
  └─ OpenRouter-compatible LLM provider
```

The API and worker are separate processes. The API is stateless except for an
in-process rate limiter; all durable state lives in MariaDB.

## Endpoints

All `/v1/*` routes except `/v1/health` require
`Authorization: Bearer <perseus-session-token>`.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/v1/health` | Toolforge health check |
| `GET` | `/auth/login?origin=https://en.wikipedia.org` | Start Wikimedia OAuth (popup) |
| `GET` | `/auth/callback` | OAuth callback; issues a one-time gadget code |
| `GET` | `/auth/complete?code=...` | Posts `{type:"perseus-auth", code}` to the source wiki |
| `POST` | `/auth/token` | Exchange the one-time code for a bearer session |
| `POST` | `/auth/logout` | Revoke the current bearer session |
| `GET` | `/v1/me` | Current user + active job |
| `GET` | `/v1/source?wiki=enwiki&title=Bibimbap&targetWiki=fa` | Page eligibility, heading tree, target equivalent |
| `POST` | `/v1/estimate` | Read-only translation and credit estimate for the selected sections |
| `POST` | `/v1/jobs` | Create a translation job |
| `GET` | `/v1/jobs` | Recent jobs for the current user |
| `GET` | `/v1/jobs/active` | The single active job, if any |
| `GET` | `/v1/jobs/lookup?wiki=...&title=...&targetWiki=fa` | Restore an active/completed/failed job for an article |
| `GET` | `/v1/jobs/:id` | Job status/progress/counts/error |
| `GET` | `/v1/jobs/:id/events?after=0` | Progress/detail log (polling) |
| `POST` | `/v1/jobs/:id/retry` | Retry unresolved translations within failed chunks |
| `POST` | `/v1/jobs/:id/finalize` | Finish with source text for unresolved units after explicit confirmation |
| `POST` | `/v1/jobs/:id/cancel` | Cancel a queued/running job |
| `GET` | `/v1/jobs/:id/output` | Completed wikitext as JSON |
| `GET` | `/v1/jobs/:id/output/article.wiki` | Download `article.wiki` |

### Create job request

```json
{
  "source": {
    "wiki": "enwiki",
    "title": "Bibimbap",
    "revisionId": 1381322117
  },
  "targetWiki": "fa",
  "selection": {
    "lead": true,
    "sections": {
      "sec-1": { "selected": true, "ownText": true },
      "sec-2": { "selected": true, "ownText": false }
    }
  },
  "acceptQuotaRisk": false,
  "replaceExisting": false
}
```

`selection` may be omitted; then the lead and every section are selected,
including each section's own text. `ownText` is the PD-022 "متن این بخش"
control: a parent can stay selected while its own prose is excluded. The
server keeps ancestor headings needed by selected descendants.

`revisionId` is optional. When supplied, the backend rejects the job with
`409 SOURCE_CHANGED` if the article has changed since the gadget read it.

### Estimate before starting

Send the same `source`, `targetWiki` and `selection` to `POST /v1/estimate`
with the bearer token. This endpoint checks the source revision, uses the
worker's section selection, extraction, chunking and prompt builder, and reads
the caller's credit. It skips link resolution, model calls, reservations and
job creation. Each account can make 30 estimates per minute.
The API rechecks page metadata and balances on every estimate. It reuses
public HTML for the same wiki and revision for up to 60 seconds, with at
most eight entries of 2 MB each. Job creation bypasses this cache.

The response contains `revisionId`, `targetWiki`, `model`, `quota` and `estimate`.

- `chunks` and `units` describe the selected work. `inputTokens`, `outputTokens`
  and `totalTokens` are heuristic first-pass predictions. They include the
  repeated prompt, chat framing and segment protocol. Weights depend on
  script and character class. The output is capped per call. Reasoning,
  repairs and retries can change actual usage.
- `estimatedCostMicros` is the projected service cost in USD microdollars at
  the configured prompt and completion price ceilings. It is not a live quote
  from the provider. Users spend tokens, not dollars.
- `largestHold` is the largest individual reservation. `requiredTokens` is
  the maximum over each chunk of prior projected spending plus its reservation.
  `shortfall` compares that requirement with free credit. `remainingTokens`
  projects free credit after completion, floored at zero.
- `status` is `fits`, `risk` or `blocked`. A single reservation that cannot
  fit current credit, service budget or the call price cap sets `blockedBy`.
  A projected shortage, `serviceRisk` or `outputLimited` prompts a warning.

Job creation recomputes the plan and checks live balances before replacing
any previous result. A risky selection returns `409 ESTIMATE_CONFIRMATION_REQUIRED`
unless the user accepts the risk with `acceptQuotaRisk: true`. Hard limits
always apply. A successful estimate does not guarantee completion. The
worker reserves funds independently for every call.

### Output

Only `completed` jobs with a non-expired result return output:

```json
{
  "jobId": "…",
  "wikitext": "…",
  "filename": "article.wiki",
  "completedAt": "2026-10-31T…",
  "expiresAt": "2026-11-01T…",
  "warnings": []
}
```

`completed` results are retained for `JOB_RETENTION_HOURS` (default 24). The
worker expires them and clears the wikitext/source snapshot; chunks are purged
after expiry.

## Job lifecycle

1. Gadget opens `GET /v1/source` for the current article.
2. User picks `fa` or `tg` and a heading selection. The gadget requests a fresh estimate before enabling start.
3. Gadget `POST /v1/jobs`; the API fetches the pinned revision, validates the
   page, stores the Parsoid HTML + section tree, and enqueues a `queued` job.
4. Worker claims it with a lease, parses the selected HTML, preserves needed
   references, builds Perseus chunks, and starts translating.
5. Valid segments are saved before repair. A failed repair preserves earlier
   translations. Retrying a failed job reuses those translations and their
   recorded usage. The separate per-call ledger governs credit.
6. When `canFinalizePartial` is true the owner can either retry or explicitly
   request `POST /v1/jobs/:id/finalize`. Finalization calls no language model.
   It fills missing units from the pinned source and applies the same output
   checks as a full translation. On failure it exposes no output.
7. A completed job exposes `outputQuality` as `complete` or `partial`. Partial
   output is terminal. Retry before finalizing if further translation is needed.
   The same copy/download routes serve both qualities.
8. Cancel is cooperative: a queued job is cancelled immediately; a running job
   is marked `cancelling` and the worker stops before the next chunk. An AI
   request already in flight may still complete and incur cost.

Statuses: `queued`, `running`, `retrying`, `completed`, `failed`,
`cancelling`, `cancelled`, `expired`, `superseded`.

## Token and cost policy

The API and worker must use the same environment. `GET /v1/me` and
`GET /v1/jobs/:id` return the authenticated account's `quota` alongside the
usual response. It contains `limit`, `spent`, `reserved`, `available`,
`serviceAvailable` and `resetsAt`. Each reservation belongs to the UTC day
when it started, including calls that finish after midnight. A positive
balance can still be insufficient for the next individual request.

1. Before each model call the worker verifies the lease and locks the
   account in MariaDB. It reserves both user tokens and service funds.
   Automatic format repairs use service funds only. A conditional update
   to the UTC day's budget serializes spending across accounts. The
   transaction commits before network I/O.
2. The prompt estimate uses UTF-8 bytes plus 128 for chat framing. The output
   allowance is twice the source bytes plus 512, with a 1024 floor and the
   configured ceiling. Reserve the sum in tokens and the estimated cost at
   both configured rate ceilings, rounded up to whole USD microdollars.
   OpenRouter receives [price filters](https://openrouter.ai/docs/guides/routing/provider-selection)
   including a zero request fee, and a [completion limit](https://openrouter.ai/docs/api_reference/parameters).
   These are admission controls. Provider tokenization and billing can vary.
   Set an independent spending limit on the provider key as a backstop.
3. Charge at most the reserved tokens for a structurally valid response
   after its chunk or resumed segment is saved. Release unused credit.
   An invalid batch with some salvageable segments costs the user zero.
   Manual retries can charge for new, saved translations. Generating the
   final wikitext and retrying generation use no additional model credit.
   Existing charges survive a later generation error or cancellation.
4. Save actual usage and cost separately from user charges. Missing counts
   leave user credit intact and retain the estimated provider token exposure.
   Missing cost retains the service reservation for that day. A definite
   rejection without usage releases both. Ambiguous transport errors stop
   automatic retries. If the worker crashes between saving and settlement,
   the next worker sweep after 15 minutes releases user credit and marks
   the call unknown. The service absorbs the risk. Repeated settlement is
   idempotent and a later response cannot debit an expired hold.
5. Budget stops preserve saved work. The owner can retry within the job
   retention period or finalize with source text for every outstanding
   unit, including unstarted chunks. Finalization requires some saved text
   and never reserves funds.

## Section selection and references

The source is parsed as a heading tree. The selection module:

- keeps the lead independently;
- keeps a section's own content independently from its children (PD-022);
- keeps ancestor headings required to preserve structure;
- removes unselected blocks before Perseus extraction;
- matches references by group and name before pruning and moves a required
  definition to a retained use without copying surrounding prose;
- requests a references list if the selected content needs one.

This is intentionally conservative. The product specification leaves the
policy for infoboxes, tables, galleries, and some template structures open; this
MVP preserves what Parsoid/Perseus already handle and does not invent a new
policy for those elements.

## Wikimedia OAuth flow

This backend is a confidential OAuth 2.0 client. It never exposes the Wikimedia
access token or the AI key to the gadget.

1. Gadget opens
   `https://<tool>/auth/login?origin=https://en.wikipedia.org` in a popup.
2. Backend redirects to Meta Wikimedia OAuth with a one-time `state` stored in
   MariaDB.
3. Callback exchanges the code, fetches the profile, upserts the Perseus user,
   and redirects to `/auth/complete?code=<one-time-gadget-code>`.
4. The complete page verifies the code record and posts
   `{type:"perseus-auth", code}` to the **exact stored source-wiki origin**.
5. Gadget calls `POST /auth/token` with the code and exchanges it for a Perseus
   bearer token (30 days by default). Store it in `sessionStorage` or memory,
   not in a wiki page.

The code is single-use and short-lived (`GADGET_CODE_TTL_SECONDS`), and is
bound to the originating wiki origin. CORS accepts source Wikipedia origins
(`https://<lang>.wikipedia.org` and `https://<lang>.m.wikipedia.org`), rejecting
`fa.wikipedia.org` and `tg.wikipedia.org` as sources.

If a browser policy (for example COOP) prevents the popup from reaching
`window.opener`, the complete page still shows the one-time code; the gadget
can provide a manual paste fallback. **CSP:** Wikimedia currently operates CSP
headers (including report-only policies). A Toolforge hostname is not
automatically inside the default-src allow-list, so verify the browser console
on the target wiki before rollout and track Wikimedia's CSP allow-list/opt-out
work.

### Gadget handshake

The gadget should keep the bearer token in memory or `sessionStorage`, never in
the wiki page source:

```js
const API = "https://perseus.toolforge.org";

function loginWithPerseus() {
  const popup = window.open(
    `${API}/auth/login?origin=${encodeURIComponent(location.origin)}`,
    "perseus-auth",
    "width=520,height=640",
  );

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("login timeout")), 120000);

    window.addEventListener("message", async (event) => {
      if (event.origin !== API) return;
      if (event.data?.type !== "perseus-auth") return;
      if (event.source !== popup) return;

      clearTimeout(timeout);
      const response = await fetch(`${API}/auth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: event.data.code }),
      });
      if (!response.ok) {
        reject(new Error("token exchange failed"));
        return;
      }
      const { token } = await response.json();
      sessionStorage.setItem("perseus-token", token);
      resolve(token);
    }, { once: true });
  });
}
```

API calls then use `Authorization: Bearer <token>`. The gadget must verify both
`event.origin` and `event.source`; the backend binds the one-time code to the
source wiki origin as a second layer.

## Local development

Node 20+ and a MariaDB/MySQL instance are required.

```bash
pnpm install --filter perseus-toolforge-backend...
pnpm --filter @perseus/core build
pnpm --filter perseus-toolforge-backend test
pnpm --filter perseus-toolforge-backend typecheck
```

Create `.env` from `.env.example`, create the database, then:

```bash
pnpm --filter perseus-toolforge-backend migrate
pnpm --filter perseus-toolforge-backend dev:api
pnpm --filter perseus-toolforge-backend dev:worker
```

The API starts on `PORT` (default `8000`). `GET /v1/health` should return
`{"ok":true}`.

### Environment

See `.env.example` for the full list. The important ones:

| Variable | Meaning |
|---|---|
| `PUBLIC_BASE_URL` | Public HTTPS origin; used for the OAuth callback/complete page |
| `DB_*` | Toolforge MariaDB credentials |
| `OAUTH_CLIENT_ID` / `OAUTH_CLIENT_SECRET` | Wikimedia OAuth consumer |
| `OAUTH_REDIRECT_URI` | Must exactly match the registered callback |
| `OPENROUTER_API_KEY` | Server-side AI key; never sent to the gadget |
| `PERSEUS_MODEL` | One of Core's allow-listed models |
| `JOB_RETENTION_HOURS` | Completed-result lifetime (default 24) |
| `JOB_METADATA_RETENTION_DAYS` | Retain terminal job metadata/events for at most 30 days |
| `MAX_CHUNKS` | Per-job chunk limit |
| `MAX_JOBS_PER_DAY` | Per-account job creation limit |
| `DAILY_USER_TOKENS` | User allowance per UTC day (100000) |
| `DAILY_PROVIDER_TOKENS_PER_USER` | All model tokens per account including repairs and unresolved usage (150000) |
| `DAILY_SERVICE_COST_MICROS` | Shared daily service budget in USD microdollars (10000000 = $10). Zero stops model traffic. |
| `MAX_CALL_COST_MICROS` | Maximum estimated cost per request (50000 = $0.05) |
| `MAX_OUTPUT_TOKENS` | Upper bound on requested completion tokens (8192) |
| `MAX_PROMPT_USD_PER_MILLION` | Maximum USD per million prompt tokens (1) |
| `MAX_COMPLETION_USD_PER_MILLION` | Maximum USD per million completion tokens (5) |
| `CHUNK_RETRIES` | Additional model calls per chunk per worker run (default 3). Includes format repairs and transport retries. A new claim or manual retry starts a new budget. |
| `AI_REQUEST_TIMEOUT_MS` | Deadline for each AI provider call (default 120 seconds) |
| `WORKER_LEASE_SECONDS` | Crash-recovery lease |

## Toolforge deployment

### 1. Create the tool, database, and OAuth consumer

- Create a Toolforge tool (for example `perseus`).
- Create a Toolforge user database and grant the tool account access.
- Register an OAuth 2.0 consumer at
  `https://meta.wikimedia.org/wiki/Special:OAuthConsumerRegistration/propose`.
  Use a confidential client and set the callback to
  `https://perseus.toolforge.org/auth/callback` (replace with your domain).
- Set the environment variables with `toolforge envvars create NAME value`
  (or the Toolforge UI). Do not commit `.env`.

### 2. Build a deployable directory

The monorepo uses `workspace:*` for Core, which npm cannot install on Toolforge.
Core is bundled into `dist/worker.js`; the packaging script writes a clean
production `package.json`:

```bash
pnpm --filter @perseus/core build
pnpm --filter perseus-toolforge-backend build:toolforge
```

This writes `apps/toolforge-backend/toolforge-dist/`.

### 3. Deploy the API

```bash
# from your machine, after building
scp -r apps/toolforge-backend/toolforge-dist/. <shell-user>@login.toolforge.org:/data/project/<tool>/www/js/

# on Toolforge
become <tool>
cd $HOME/www/js
npm install --omit=dev
npm run migrate
toolforge webservice node20 start
```

`service.template` sets one replica, 1 CPU, 1 GiB RAM, and the health check.
The API is intentionally single-replica because rate limiting is in-process and
the OAuth/complete page is stateless.

### 4. Deploy the worker

The worker must be a separate continuous job; it must not be started as a
webservice.

```bash
toolforge jobs run perseus-worker \
  --image node20 \
  --continuous \
  --command "npm --prefix $HOME/www/js run start:worker" \
  --mem 1Gi \
  --cpu 1
```

Check `toolforge jobs run --help` for the exact flags in your Toolforge
environment. Only one worker is expected. The lease columns make a second
worker safe, but the MVP is sized for one.

### Redeploy Core and worker changes to an existing tool

From the repository root on your development machine, rebuild Core before the
backend bundle. Replace `<shell-user>` with your Wikimedia developer shell
username and `<tool>` with the Toolforge tool name:

```bash
pnpm --filter @perseus/core build
pnpm --filter perseus-toolforge-backend build:toolforge
scp -r apps/toolforge-backend/toolforge-dist/. <shell-user>@login.toolforge.org:/data/project/<tool>/www/js/
ssh <shell-user>@login.toolforge.org
```

On the Toolforge bastion, switch to the tool account, install the packaged
runtime dependencies inside the Node 20 webservice shell, then restart both
long-running processes:

```bash
become <tool>
toolforge webservice node20 shell
cd "$HOME/www/js"
npm install --omit=dev
npm run migrate
exit
toolforge webservice node20 restart
toolforge jobs restart perseus-worker
toolforge jobs show perseus-worker
toolforge jobs logs perseus-worker
```

Apply `002_token_usage.sql` before restarting the API and worker. Check `/v1/health`, run a fresh
translation that needs an individual segment fallback, and confirm the job
reaches `completed` with no protocol markers in its output. An existing failed
job may be retried through `POST /v1/jobs/:id/retry` after the worker restarts.

### 5. Verify

- `https://<tool>.toolforge.org/v1/health`
- `GET /auth/login?origin=https://en.wikipedia.org` opens Meta OAuth.
- After login, `/auth/complete` posts to the opener.
- Create a job from an eligible article and watch `/v1/jobs/:id` progress.
- Completed jobs produce `/v1/jobs/:id/output/article.wiki`.
- Check worker logs with `toolforge jobs logs perseus-worker` (or the jobs UI).

## Database

`migrations/002_token_usage.sql` adds `model_calls` and `service_budget`.
The ledger stores IDs, model, call purpose, limits, usage and settlement
without article text or prompts. It survives job replacement and expiry.
The worker prunes ledger days older than `JOB_METADATA_RETENTION_DAYS`.

`migrations/001_init.sql` creates users, sessions, OAuth states, gadget codes,
jobs, chunks, and events. Important details:

- `jobs.active_slot` is a generated column and is `1` only for
  `queued/running/retrying/cancelling` jobs. `UNIQUE(user_id, active_slot)`
  enforces "one active job per account" at the database level.
- `job_chunks` persists successful translations so retries never redo good
  chunks.
- `job_events` is the detail log; the UI hides it by default.
- `source_html` and `result_wikitext` are cleared on expiry/cancel/supersede.
- Set `PERSEUS_TEST_DB_NAME` (and optional `PERSEUS_TEST_DB_HOST`, `PERSEUS_TEST_DB_PORT`,
  `PERSEUS_TEST_DB_USER`, `PERSEUS_TEST_DB_PASSWORD`) to run the claim, cancellation and quota
  integration test against a disposable, migrated MariaDB database.

Apply migrations with `npm run migrate` (`node dist/migrate.js` in the
production bundle). Migrations are additive and versioned by filename.

## Security and privacy

- AI credentials and Wikimedia OAuth secrets stay in server environment
  variables; the gadget only receives a Perseus bearer token.
- No article text is written to application logs. Events log job/chunk IDs,
  counts, error codes, and short error messages.
- Source HTML and generated wikitext are stored only for the job lifetime and
  are deleted on expiry (24h by default), cancel, or supersede. Failed jobs
  also receive a 24h expiry so their source snapshot cannot live forever.
- Expired, cancelled, and superseded job rows are deleted after 30 days by
  default; their events and chunks are removed by foreign-key cascade.
- The API accepts only Wikipedia source origins and only Wikipedia source wikis
  other than `fa`/`tg`. It does not fetch arbitrary URLs.
- The gadget must not use this service as a general-purpose proxy.
- The complete page has a restrictive CSP and posts only to the origin stored
  with the one-time code.

## Deliberate limitations / open product decisions

- No preview, review editor, draft creation, or publishing. Only JSON/wikitext
  delivery, as the specification requires.
- Complex citation layouts still need validation on real Parsoid snapshots.
- Section selection currently operates on headings and content blocks. The
  open questions about infoboxes, tables, galleries, and category policy are
  not decided here.
- Automatic retries are per chunk and bounded. Cancellation aborts an active AI
  request; cost may still be incurred.
- The worker is single-job, single-process. It is sufficient for the MVP but
  not a multi-tenant queue; a second worker is safe at the lease level, not a
  throughput plan.
- Core, CLI and the server use `tg` for Tajik Wikipedia.
- Toolforge's proxy rate-limits clients; the API uses polling for progress. The
  gadget should poll no faster than every 2 seconds and stop when the job is
  terminal.

## Tests

```bash
pnpm --filter perseus-toolforge-backend test
```

The suite covers:

- heading tree construction and PD-022 parent/own-text selection;
- reference-section/definition retention;
- empty and unknown selections;
- strict protected-marker validation and final protocol-leak checks;
- OAuth code exchange, origin binding, bearer auth, job ownership, CORS
  preflight, and one-active-job enforcement;
- a synthetic end-to-end worker run (translation, validation, merge,
  generation) with a mocked provider;
- attribute-entity normalization before HTML-to-wikitext.

The MariaDB test is opt-in. The suite does not call live MediaWiki or LLM
services and does not establish real article coverage.

## Relationship to `apps/backend`

`apps/backend` (Cloudflare Worker + D1) is a separate service. This is a
parallel, Toolforge-native implementation. Once the Toolforge backend is
validated, the migration can move the product surface here without breaking the
desktop client that still uses the Cloudflare API.
