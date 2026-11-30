# Sprint Health Dashboard

A dashboard for engineering managers to track sprint health across teams:
velocity, completion, carryover, sprint goals and workload. Data comes from
CSV exports or a live Linear or Azure DevOps sync, and new risk alerts can be
posted to Slack.

- **Frontend:** React + Vite (`src/`). It only renders what the API returns. It
  doesn't store or calculate anything.
- **Backend:** Express (`server/`). It handles import and sync, every
  calculation, alert evaluation, and the Anthropic calls.
- **Database:** Postgres, accessed through Prisma (`prisma/`).

![Team dashboard: velocity, completion, carryover and trend signals](docs/screenshot.jpg)

## Features

| Area | What it does | Where |
| --- | --- | --- |
| **CSV import** | Upload a Jira/Linear-style export, map columns and status/type values, and merge into the database. Re-importing never duplicates anything. | Upload page · `server/lib/importer.js` |
| **AI-assisted mapping** | **Auto-map columns** matches headers by name first, then Claude confirms, corrects or improves every field and every status/type value, with a confidence level and a plain-English reason you can see via an info icon. You always review the result before importing. | `src/lib/mapping.js` · `POST /api/infer-mapping` · `POST /api/infer-value-mapping` |
| **Backend + database** | Postgres via Prisma, with committed migrations. A zero-install local database is available through PGlite. | `prisma/` · `server/` |
| **Scrum + Kanban** | Teams are `scrum` (sprints) or `kanban` (fixed-length periods). Trends and labels adapt to each. | `teams.sprint_type` · `server/lib/periods.js` |
| **Team dashboards** | Velocity, completion, carryover, sprint composition and a sprint table, with a drill-down per sprint that includes an AI health summary. | Team and sprint pages |
| **Trend detection** | Flags rising carryover, rising bug share, dropping velocity, repeated goal misses, and stable velocity (a positive flag). | `server/lib/trends.js` |
| **Sprint goals** | Set a goal per sprint and mark it met, partially met or not met. Status shows in the sprint table. | Sprint drill-down |
| **People view** | Per-person workload and distribution: points over time, type mix, carried-over and dropped tickets. Sorted by name, not ranked. | Team → **People** tab · `server/lib/people.js` |
| **Org benchmarking** | Each team's latest completion and carryover rates plus velocity variation, placed in the org distribution (percentile and median), shown as context rather than a ranking. | Org overview · `server/lib/benchmarks.js` |
| **Teams** | Teams in a CSV are created on import. **New team** (Overview, or the team switcher) creates an empty one to connect to Linear or Azure DevOps. | Overview · `POST /api/teams` |
| **Live Linear sync** | Connect a Linear team with a personal API key. Cycles become sprints; teams without cycles get periods. Uses the same merge rules as CSV import, with every ticket tagged by `source`. | Team → **Settings** · `server/integrations/` |
| **Live Azure DevOps sync** | Connect an Azure DevOps project with a personal access token. Iterations become sprints; projects without dated iterations get periods. Same merge rules, with tickets tagged `azure_devops`. | Team → **Settings** · `server/integrations/providers/azureDevops.js` |
| **Alerting** | Risk trends become alerts, re-evaluated after every import and sync. A bell in the nav bar, org and team signal panels, and acknowledge, with no duplicate spam. | Nav bar · `server/lib/alerts.js` |
| **Slack notifications** | New alerts are posted to one Slack channel through an Incoming Webhook: one message per evaluation, never repeated on re-checks. | Team → **Settings** · `server/notifications/slack.js` |

## Quick start

```bash
npm install                # also runs `prisma generate`
cp .env.example .env       # then set ANTHROPIC_API_KEY and INTEGRATION_ENCRYPTION_KEY (and DASHBOARD_BASE_URL for Slack links)
                           # (DATABASE_URL defaults to the local DB)

npm run db:local           # terminal 1: zero-install local Postgres (PGlite) on :54329
npm run db:migrate         # once, and after pulling new migrations
npm run dev:all            # terminal 2: Vite on :5173 + API on :3001
```

Open http://localhost:5173, go to **Upload**, and import `sample-sprint-data.csv`.

**Keyboard:** `Ctrl+K` / `⌘K` (or `/`) opens the team switcher, which also
jumps to Overview, Upload and New team. On a sprint drill-down, `[` and `]`
step to the previous and next sprint.

## Frontend layout

```
src/
  pages/            one component per route (lazy-loaded)
  components/
    ui/             primitives: Panel, StatCard, Dialog, Skeleton, EmptyState, Badge…
    charts/         Recharts wrappers sharing ChartFrame + ChartTooltip
    alerts/ import/ org/ team/ settings/ layout/   feature components
  lib/
    api.js          every API call, plus a tiny event bus ('data' | 'alerts')
    useApi.js       stale-while-revalidate fetching hook
    format.js       number, percent, date and plural formatting
    mapping.js      CSV column/value auto-mapping heuristics
    uiClasses.js    shared Tailwind class fragments (cards, tables, buttons, fields)
```

## Database

### Why Prisma + plain Postgres (not the Supabase client)

The app uses **Prisma against a standard Postgres connection string**. It
doesn't use the Supabase JS client. Reasons:

- **Works anywhere.** The same code runs against local Postgres, Supabase, Neon,
  RDS and others. Supabase *is* Postgres, so moving to it only means changing
  `DATABASE_URL` (see below). The app isn't tied to a vendor SDK.
- **Migrations in the repo.** The schema lives in `prisma/schema.prisma`, and
  SQL migrations are committed under `prisma/migrations/`.
- **No setup to get started.** `npm run db:local` runs a real Postgres (PGlite,
  compiled to WASM) with no Docker or install. It stores its data in `.pglite/`,
  which is gitignored. For production, point at real Postgres.
- **Server-only access.** The browser never talks to the database. Supabase's
  row-level-security model isn't needed yet, and can be added later if the
  frontend ever queries the database directly.

### Using Supabase

1. Create a project, then open **Project Settings → Database → Connection string**.
2. In `.env`, set `DATABASE_URL` to the **pooled** URL (port 6543, add
   `?pgbouncer=true`) and `DIRECT_URL` to the **direct/session** URL (port 5432).
   The app uses the pooled URL. Migrations use `DIRECT_URL`, because
   `prisma.config.js` prefers it when it's set.
3. Run `npm run db:migrate`.

### Schema

```
organizations (id, name)
  └── teams (id, org_id → organizations, name, sprint_cadence_days = 14, sprint_type: scrum|kanban)
        └── sprints (id, team_id → teams, name, start_date, end_date, ai_summary, ai_summary_generated_at,
                     sprint_goal, goal_met: met|partially_met|not_met|null)
              └── tickets (id, sprint_id → sprints, ticket_id, story_points, status, type,
                           assignee, date_completed, source: csv|linear|azure_devops, created_at, updated_at)
        └── integrations (id, team_id → teams (unique), provider: linear|azure_devops, status: pending|connected,
                          api_key_encrypted (encrypted credentials JSON), external_account, external_team_id,
                          external_team_name, last_synced_at, last_sync_error, last_sync_stats)
        └── alerts (id, team_id → teams, trend_type, severity: critical|warning, label, details (jsonb),
                    created_at, updated_at, acknowledged_at, acknowledged_by, resolved_at)

slack_integrations (id, webhook_url_encrypted, webhook_hint, created_at, last_delivered_at, last_delivery_error)
    one org-wide row (v1)
```

- All foreign keys use `ON DELETE CASCADE`. Deleting a team removes its sprints
  and tickets.
- `status` (`done | carried_over | dropped`) and `type`
  (`feature | bug | tech_debt | other`) are Postgres enums, so bad values
  can't get in.
- **Indexes.** Each child table has a composite unique index that also serves
  as the merge key: `teams(org_id, name)`, `sprints(team_id, name)` and
  `tickets(sprint_id, ticket_id)`. Postgres can use the leading column of a
  composite index on its own, so these also cover every `WHERE team_id = …` and
  `WHERE sprint_id = …` query. Separate single-column indexes would duplicate
  them and slow down writes.
- **One org for now.** The backend creates `Default Organization` on first use
  (override with `ORG_NAME`). Every query is still scoped by `org_id`, so
  multi-org support only needs a change to how the org id is resolved
  (`server/lib/org.js`).
- **AI summary cache.** `sprints.ai_summary` replaces the old per-browser
  localStorage cache. It's cleared automatically when an import changes that
  sprint's tickets.
- **Sprint goals.** `sprint_goal` (free text) and `goal_met` are set from the
  sprint drill-down page. A null `goal_met` means the sprint hasn't been
  assessed yet. Re-importing a CSV never touches either field.
- **Sprint dates.** CSV exports don't include them, so `start_date`/`end_date`
  stay null after an import. When every sprint in a team has a start date,
  sprints are ordered by date. Otherwise they're ordered by natural name order
  ("Sprint 2" before "Sprint 10").

To change the schema, edit `prisma/schema.prisma` and run
`npm run db:migrate:dev -- --name <change>`. That command needs a Postgres that
allows a shadow database. PGlite doesn't, so there you can use
`npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script -o prisma/migrations/<timestamp>_<change>/migration.sql`
(this diffs the migrated database against the schema), then run `npm run db:migrate`.

## API

All endpoints are under `/api`. Vite proxies `/api` to the backend during
development. Set `API_URL` if the backend isn't on `localhost:3001`.

| Method & path | Purpose |
| --- | --- |
| `POST /api/import` | Body: `{ rows, columnMap, statusMap, typeMap, newTeams }`, i.e. the parsed CSV rows plus the user's mappings. `newTeams` is `{ "<team name>": { sprintType, sprintCadenceDays? } }` and is required for every team in the file that doesn't exist yet (see [Scrum and kanban teams](#scrum-and-kanban-teams)). Upserts teams → sprints → tickets in one transaction. Returns `{ importedCount, inserted, updated, unchanged, skippedRows, skippedNoDateRows, duplicateRows, newTeams, teamCount, sprintCount, previewRows, alerts }`, where `alerts` holds the alert evaluation counts (see [Alerts](#alerts)). |
| `GET /api/teams` | `{ teams: [{ id, name, sprintCadenceDays, sprintType, sprintCount, syncProvider }] }`. `syncProvider` is `'linear'` or `'azure_devops'` when the team syncs from a tracker, otherwise `null`. |
| `POST /api/teams` | Body: `{ name, sprintType, sprintCadenceDays? }`. `sprintType` is required; `sprintCadenceDays` (1–90) is required for scrum and defaults to 14 for kanban. Returns `{ team }` (`201`), or `409` if the name is taken. |
| `PATCH /api/teams/:teamId` | Body: `{ name?, sprintType?, sprintCadenceDays? }`, where `sprintType` is `scrum` or `kanban` and `sprintCadenceDays` is 1–90. Returns `{ team, periods, alerts }`. Switching to kanban, or changing a kanban team's period length, rebuilds its reporting periods and `periods` reports what moved (otherwise `null`). A rename to a taken name returns `409`. A team that syncs from an issue tracker can't change its sprint type, which the sync sets, and a synced kanban team can't change its period length, which keys its periods (both return `409`). |
| `GET /api/teams/:teamId/sprints` | `{ team, sprints: [stats…], keyStats: { avgVelocity, completionRatePct, carryoverRatePct, previousCompletionRatePct, previousCarryoverRatePct, latestSprint, currentSprint, reportableCount } }`. Sprints are oldest first. Key stats use finished sprints only (see [Finished vs. in-progress sprints](#finished-vs-in-progress-sprints)); `currentSprint` is the one still running, if any. |
| `GET /api/teams/:teamId/trends?window=6` | Trend flags over the team's last `window` sprints (2–24, default 6). Returns `{ window, sprintsAnalyzed, flags: [{ kind, severity, title, detail, streak, sprints }] }`. `kind` is `carryover`, `bug_ratio`, `velocity` or `goal`, and `severity` is `warning` or `positive`. |
| `GET /api/teams/:teamId/people?sprints=6` | Everyone with assigned tickets in the team's last `sprints` sprints (1–24, default 6), sorted by name. Returns `{ team, window, sprints, people }`. Each person has `name, activeSprints, ticketCount, assignedPoints, completedPoints, avgCompletedPerSprint, carriedOverCount, droppedCount, carryoverCount, typeBreakdown: [{ type, points, pct }], history: [{ sprintId, sprint, assigned, completed, ticketCount }]`. Unassigned tickets are left out. |
| `GET /api/teams/:teamId/people/:assignee?sprints=6` | One person, same stats as above plus `tickets` (each with its `sprint`) and `carryoverTickets` (the carried-over and dropped subset). URL-encode the name. Returns 404 if they have no tickets in the window. |
| `GET /api/sprints/:sprintId` | `{ sprint, team, stats, tickets: [...], aiSummary: { summary, generatedAt } \| null }`. `sprint` includes `sprintGoal` and `goalMet`. Each ticket includes its `source` (`csv`, `linear` or `azure_devops`). |
| `PATCH /api/sprints/:sprintId` | Body: `{ sprintGoal?, goalMet? }`, where `sprintGoal` is a string or `null` (a blank string clears it) and `goalMet` is `met`, `partially_met`, `not_met` or `null`. Only the fields you send are changed. Returns `{ sprint, alerts }`. Sending `goalMet` re-evaluates alerts, because goal assessments drive the goal-miss trend. |
| `GET /api/org/rollup` | `{ totalTeams, totalActiveSprints, avgCompletionRate, teamsReporting, teamSummaries: [{ teamId, team, sprintStats, latest, previous, current, trend }] }`. `avgCompletionRate` is `null` when no team has a finished sprint yet. |
| `GET /api/org/benchmarks` | Each team's latest-sprint completion and carryover rates plus velocity variation. Returns `{ window, teamCount, medians, teams }`, with teams in name order. Each metric is `{ value, percentile, vsMedian }`, and each team also has `latestSprint` and `velocityTrend` (`stable_or_improving`, `dropping` or `null`). |
| `GET /api/teams/:teamId/integrations` | `{ integration: null \| { provider, status, externalAccount, externalTeamId, externalTeamName, lastSyncedAt, lastSyncError, lastSyncStats, connectedAt } }`. Credentials are never returned. |
| `POST /api/teams/:teamId/integrations` | Body: `{ provider: 'linear', apiKey }` or `{ provider: 'azure_devops', organization, pat }`. Validates the credentials with the provider, stores them encrypted as a `pending` integration, and returns `{ integration, account, remoteTeams }` (Linear teams / Azure DevOps projects). Errors: `400 INVALID_INPUT`, `400 INVALID_API_KEY`, `422 NO_TEAMS`. |
| `PATCH /api/teams/:teamId/integrations` | Body: `{ externalTeamId }`. Confirms which Linear team or Azure DevOps project maps to this dashboard team, and the integration becomes `connected`. |
| `DELETE /api/teams/:teamId/integrations` | Disconnects and deletes the stored key. Synced tickets stay. |
| `POST /api/teams/:teamId/integrations/sync` | Runs a sync now and returns `{ integration, result, alerts }` with the counts. Failures come back with a clear `error` and a `code`, and are also saved as `lastSyncError`. |
| `GET /api/alerts?teamId=&severity=&status=` | Lists alerts, sorted by severity (critical first) and then newest. `severity` is `critical` or `warning`. `status` is `active` (the default: not acknowledged and not resolved), `acknowledged`, `resolved` or `all`. Returns `{ alerts }`. |
| `GET /api/org/alerts` | Every active alert in the org, in the same order. Feeds the nav bell and Org signals. Returns `{ count, alerts }`. |
| `PATCH /api/alerts/:alertId/acknowledge` | Body: `{ acknowledgedBy? }`. Acknowledges the alert; calling it again changes nothing. Returns `{ alert }`. |
| `POST /api/alerts/evaluate` | Re-runs alert evaluation for every team. Returns `{ teams, created, updated, resolved }`. |
| `GET /api/slack-integration` | `{ connected: false }` or `{ connected: true, webhookHint, connectedAt, lastDeliveredAt, lastDeliveryError }`. The webhook URL is never returned. |
| `POST /api/slack-integration` | Body: `{ webhookUrl }`. Sends "Sprint Health Dashboard connected ✅" and saves the webhook only if Slack accepts it, replacing any previous one. |
| `POST /api/slack-integration/test` | Re-sends the test message to the saved webhook. |
| `DELETE /api/slack-integration` | Stops Slack notifications and deletes the stored webhook. |
| `DELETE /api/data` | Deletes every team, sprint and ticket in the org. This is the **Clear all data** button. |
| `POST /api/sprint-summary` | Body: `{ sprintId }`. Loads the sprint from the database, asks Claude for a health summary, caches it on the sprint, and returns `{ summary, generatedAt }`. |
| `POST /api/infer-mapping` | Body: `{ headers, sampleRows, heuristicMapping }`. AI confirms/corrects the heuristic's column guess for CSV import (see below). Returns `{ fields: { <field>: { column, confidence, reason } } }`. |
| `POST /api/infer-value-mapping` | Body: `{ status: { values, guesses }, type: { values, guesses } }`. AI confirms/corrects the heuristic's status/type value guesses. Returns `{ status: { <raw value>: { value, confidence, reason } }, type: {...} }`. |
| `GET /api/health` | Checks the database connection. |

Each per-sprint stats object contains `sprintId, sprint, committed, completed,
ticketCount, doneCount, carriedOverCount, droppedCount, completionPct,
carryoverPct, byType, sprintGoal, goalMet, carriedOverPoints, droppedPoints,
inProgress, upcoming`.

### Finished vs. in-progress sprints

A sprint (or kanban period, or synced cycle) whose end date is today or later
is **in progress**; one whose start date is in the future is **upcoming**.
Neither counts toward headline numbers, trends, benchmarks or alerts, because
their numbers are partial: a sprint on day 2 would otherwise look like a
velocity collapse and raise an alert. They still appear in the sprint table
and chart (marked, and hatched in the chart), and the team dashboard shows
the running one in a strip above the stats. Sprints without dates (a typical
CSV import) are always treated as finished.

Invalid input gets a `4xx` with an `{ error }` message, and integration
errors also carry a stable `code`. Malformed JSON bodies get `400`, and
bodies over 25 MB get `413`.

### Import merge rules

These match the old localStorage behavior:

- A ticket is identified by **team + sprint + external `ticket_id`**. In the
  database that's the `(sprint_id, ticket_id)` unique key. Re-importing the
  same ticket updates it in place, so re-uploading a file never duplicates
  anything.
- Teams and sprints are matched by name and created on first sight. A new
  team gets the way of working chosen on the mapping screen (`newTeams`).
- Rows missing team or ticket id are skipped, and so are scrum rows with no
  sprint and kanban rows with no valid completion date. If a status or type
  isn't mapped, it becomes `dropped` or `other`. If the same ticket appears
  twice in one file, the last row wins.
- Rows whose values haven't changed are left alone and counted as
  `unchanged`, so `updated_at` and cached AI summaries only change when the
  data really changes.
- **Limits:** the upload screen rejects empty files, header-only files,
  files over 20 MB and files over 50,000 rows before anything is sent. It
  warns about rows whose column count doesn't match the header. Only the
  mapped columns are uploaded.

### Scrum and kanban teams

Each team is either **scrum** or **kanban** (`teams.sprint_type`), with a
cadence in days (`teams.sprint_cadence_days`).

- **Scrum** teams work exactly as before. Sprints come from the CSV's Sprint
  column (or from Linear cycles / Azure DevOps iterations), and
  `sprint_cadence_days` is the sprint length.
- **Kanban** teams have no sprints. Tickets are grouped into **reporting
  periods**: fixed windows of `sprint_cadence_days` days (14 by default),
  chosen by each ticket's completion date. Periods line up to a fixed Monday
  (2024-01-01), so a given date always lands in the same period. A period is
  stored as an ordinary `sprints` row named `YYYY-MM-DD – YYYY-MM-DD`, with
  `start_date`/`end_date` set. Stats, trends, people views and the
  `/team/:id/sprint/:sprintId` drill-down therefore work on periods without
  changes. The UI shows them as date ranges ("Period: Sep 1–14").
- A kanban CSV doesn't need a Sprint column, but Date Completed is required.
  Rows without a valid date are skipped (`skippedNoDateRows`). When a ticket
  shows up with a new completion date, it moves to the new period, and a
  period left empty is removed. If one file lists the same kanban ticket on
  several dates, only its latest row is kept.
- When the import creates a team, the mapping screen asks whether it's Scrum
  or Kanban. Scrum teams also need a sprint length.
- Switching a team to kanban in **Team → Settings**, or changing a kanban
  team's period length, rebuilds its periods from completion dates. A ticket
  that appears in several old sprints is kept once, where it finished.
  Sprints left empty are removed, along with their goals and AI summaries.
  Tickets without a completion date stay where they are. Switching back to
  scrum leaves the periods in place. Synced teams get their periods from the
  sync instead.
- The org view uses "sprint" when every team is scrum, "period" when every
  team is kanban, and "cycle" when there's a mix. It also shows each team's
  latest sprint or period.

The same rebuild is available as a backfill for existing data. It covers
every kanban team that isn't synced from an issue tracker, leaves scrum
teams alone, and is safe to re-run:

```bash
npm run db:backfill-periods
```

### Client data loading

Pages load through `useApi` (`src/lib/useApi.js`), a small
stale-while-revalidate cache: going back to a page shows its last data
straight away and refreshes in the background. Imports, syncs, clears, goal
and team-setting changes and AI summaries all clear the cache. The nav
bar's team list and alert bell refresh on those same events (and the bell
also on window focus), not on every navigation.

### Where the calculations live

All of these live in `server/lib/stats.js`: completion rate, carryover rate,
3-sprint average velocity, trend and org averages. They're pure functions with
unit tests (`npm test`). Per-sprint totals come from a single
`GROUP BY sprint_id, status, type` query rather than loading every ticket.

Trend detection lives in `server/lib/trends.js` and is also unit-tested. It
looks at the last 6 sprints by default. Thresholds are in `TREND_CONFIG`.

| Flag | Fires when |
| --- | --- |
| Carryover rising | The carryover rate went up in each of the last 3+ sprints. |
| Bug share rising | Bug points ÷ total points went up in each of the last 3+ sprints. |
| Velocity dropping | Completed points fell by 20%+ in each of the last 2+ sprints. |
| Velocity stable (positive) | Completed points didn't dip by 10% or more in each of the last 4+ sprints. |
| Goal missed | The last 2+ *assessed* sprints were `not_met` or `partially_met`. Sprints that haven't been assessed are skipped. |

"In each of the last N sprints" counts sprint-over-sprint changes that end at
the latest sprint. So "3 rises in a row" needs 4 sprints of history, and a
trend that has already reversed isn't flagged. Sprints with no tickets are
ignored. Kanban teams are handled the same way, with each imported period
treated as a sprint.

**People view** (`server/lib/people.js`). This shows how work was
distributed, not a ranking, so people are listed by name and any numeric sort
is opt-in. A person's average counts only the sprints they had tickets in, so
someone who joined recently isn't shown at a fraction of their real pace.
Their "carryover" is their assigned tickets that ended up carried over or
dropped. Type percentages are shares of the points they completed. Tickets
with no assignee (or a blank one) are left out.

**Benchmarks** (`server/lib/benchmarks.js`). These use each team's latest
sprint that has tickets. Velocity variation is the coefficient of variation
of completed points over the last 6 sprints (at least 3 are needed), and
`velocityTrend` comes from the trend engine. A team's percentile is the share
of *other* teams it does better than, with ties counting half. Lower carryover
and lower variation count as better. That puts 50 at the middle, and a lone
team gets no percentile.

## Linear sync

Instead of exporting CSVs, a team can pull issues straight from Linear. Go to
**Team → Settings → Integrations → Connect Linear** and paste a personal API
key (in Linear: Settings → Security & access → Personal API keys). Then pick
the Linear team and confirm; the first sync runs straight away. After that,
use **Sync now**. There's no background schedule yet.

**Setup:** set `INTEGRATION_ENCRYPTION_KEY` in `.env` (see `.env.example`).
Keys are encrypted at rest with AES-256-GCM and are never sent back to the
browser.

**How Linear maps to the dashboard**

- **Cycles are sprints.** Each Linear cycle that ended within the last 180
  days (`SYNC_LOOKBACK_DAYS`), or is still running, becomes a sprint named
  `Cycle N` (plus its name, if it has one) and keeps its dates. Cycles that
  haven't started yet are skipped unless they already contain synced issues.
- **Teams without cycles** are treated as kanban. Finished issues are grouped
  into fixed periods of the team's cadence (default 14 days), by completion or
  cancel date. Periods are anchored to a fixed date, so re-syncing never moves
  a ticket between periods. Syncing also switches the dashboard team to
  kanban (or back to scrum when the Linear team uses cycles).
- **Status** comes from the workflow state type: `completed` becomes done and
  `canceled` becomes dropped. Unfinished issues in a cycle that has ended
  count as carried over, including ones Linear has since moved to the next
  cycle (via `uncompletedIssuesUponClose`). Unfinished work in the current
  cycle, or with no cycle, is left out until it finishes or its cycle closes.
- **Type** comes from labels: bug/defect/incident, then tech debt/refactor/chore,
  then feature/enhancement/improvement/story. Anything else is `other`.
- **Points** are the issue's estimate, 0 if there's none. The **assignee** is
  the user's full name, matching what CSV exports usually contain.
- **Merging** works the same way as CSV import (team + sprint + ticket id),
  so syncing twice never duplicates anything. A CSV row for the same ticket
  in the same sprint gets merged too. Every ticket records its `source`
  (`csv` or `linear`), and CSV import still works for synced teams; the
  upload screen says when it will merge with synced data.

**Adding another provider (e.g. Jira):** write
`server/integrations/providers/jira.js` implementing the interface described
in `server/integrations/index.js` (Azure DevOps is a second worked example),
register it there, add `jira` to the `IntegrationProvider` and
`TicketSource` enums, and add its form fields to
`src/lib/integrationProviders.js`. The routes, storage, encryption, merge
code and settings UI don't change.

## Azure DevOps sync

Works like the Linear sync, for teams that plan in Azure Boards. Go to
**Team → Settings → Integrations → Connect Azure DevOps**.

**Setup**

1. In Azure DevOps, open **User settings** (top right) → **Personal access
   tokens** → **New Token**.
2. Pick the organization you sync from, set an expiry, and grant these
   scopes: **Work Items → Read** and **Project and Team → Read**. Copy the
   token; Azure DevOps shows it only once.
3. In the dashboard, enter the **organization**: the part after
   `dev.azure.com/`. Pasting the whole URL
   (`https://dev.azure.com/fabrikam` or `https://fabrikam.visualstudio.com`)
   works too. Then paste the **token** and click **Validate**.
4. Pick the **project** from the list, then click **Connect and sync**.

The token is encrypted with `INTEGRATION_ENCRYPTION_KEY`, just like Linear
keys. When the token expires, syncs fail with a clear message; disconnect and
reconnect with a new one.

**How Azure DevOps maps to the dashboard**

- **Work items:** User Story, Product Backlog Item (the Scrum process's
  equivalent), Bug and Task items changed in the last 180 days
  (`SYNC_LOOKBACK_DAYS`), fetched with a WIQL query.
- **Iterations are sprints.** Each dated iteration named in a work item's
  Iteration Path becomes a sprint (for example `Release 1 / Sprint 2`) and
  keeps its dates. If none of the project's recent work items sit in a dated
  iteration, the project is treated as **kanban**: finished work is grouped
  into fixed periods by close date, the same as Linear teams without cycles.
- **Status** comes from each work item type's state *category*, so Agile,
  Scrum, Basic, CMMI and custom processes all work. Completed states (Closed,
  Done) become done and Removed becomes dropped. Unfinished items in an
  iteration that has ended count as carried over, and unfinished items in the
  current iteration are left out until it ends. Unlike Linear, Azure DevOps
  doesn't record what was unfinished when an iteration closed, so an item
  moved on to the next iteration only counts there.
- **Type:** Bug becomes `bug`. Otherwise it's `tech_debt` if a tag says so
  (tech debt, refactor, chore, maintenance, cleanup), else `feature`.
- **Points** come from Story Points, or Effort for the Scrum process. The
  ticket id is the work item id, and the assignee is the Assigned To display
  name. Merging, the `source` tag (`azure_devops`) and the upload-screen note
  work the same way as for Linear.

## Slack alert notifications

New alerts can be posted to a Slack channel through an **Incoming Webhook**,
with no Slack app installation or OAuth. There's one destination for the
whole org (v1), covering alerts from every team.

**Setup**

1. In Slack, go to **Apps → Incoming Webhooks** (or create an app at
   api.slack.com/apps, turn on **Incoming Webhooks**, and choose **Add New
   Webhook to Workspace**). Pick the channel and copy the webhook URL
   (`https://hooks.slack.com/services/…`).
2. In the dashboard, go to **Team → Settings → Integrations → Slack alert
   notifications**, paste the URL and click **Test connection**. The
   dashboard posts "Sprint Health Dashboard connected ✅" and saves the webhook
   only if Slack accepts that message.
3. Set `DASHBOARD_BASE_URL` in `.env` to the dashboard's public URL, so the
   links in messages work.

**What gets posted**

- Only **newly created** alerts. Re-checks of an alert that's still open,
  refreshed numbers and escalations never post again, and an acknowledged
  alert only posts again after it has resolved and re-triggered.
- One Block Kit message per evaluation (import, sync or manual), listing up
  to 10 new alerts with their team, label and details, plus an **Open team**
  link to the dashboard. 🔴 *Critical risk* and 🟠 *Warning* are framed
  differently, and the heading escalates to 🚨 when anything is critical.
- If Slack rejects or can't be reached, the import or sync still succeeds.
  The failure appears in the Slack settings ("Last delivery failed: …"), and
  **Send test message** checks the connection again.
- The webhook URL is a secret (anyone holding it can post to your channel).
  It's stored encrypted, only a masked hint is ever shown, and the server
  only posts to `hooks.slack.com`.

## Alerts

Alerts turn the trend engine's **risk** flags into items someone can see and
acknowledge. Positive trends, such as stable velocity, appear on the team
dashboard but never raise an alert.

**When alerts are evaluated:** after every CSV import, after every Linear or
Azure DevOps sync, whenever a sprint's goal status is changed, and on
`POST /api/alerts/evaluate`. Each run checks every team's last 6
sprints.

**Lifecycle (no duplicate spam):**

- A risk trend with no open alert creates one.
- While the trend continues, that alert's text and numbers are refreshed in
  place, so there's never a second alert for the same `trend_type`.
- When the trend stops firing, the alert is resolved (`resolved_at`).
- **Acknowledging** hides the alert from the bell and signal panels. It stays
  open, and quiet, for as long as the trend continues. The same trend only
  alerts again after it has resolved and then re-triggered.
- **Severity:** `warning` when the trend first fires. It becomes `critical`
  once the trend has run 2 sprints longer than it took to trigger (for
  example, carryover rising 5 sprints in a row instead of 3).
- Each team is evaluated in a transaction that holds a Postgres advisory lock,
  so a sync and an import finishing at the same moment can't create duplicate
  alerts.

**Where alerts show up:**

- The **nav bar bell** shows the number of active alerts across the org. It
  opens a dropdown of the latest ones, with an inline Acknowledge on each.
- **Org overview → Needs attention** lists every active alert, and teams
  with alerts sort to the top of the teams table. With none, it shows "No
  active risk signals".
- **Team dashboard → Trends & signals** shows the team's active alerts with
  Acknowledge, acknowledged trends that are still present (muted), and
  positive trends.

**Next steps beyond this build:** evaluation is trigger-based on purpose. The
natural extensions are:

1. **Scheduled evaluation.** Run `evaluateAlerts` (and integration syncs) on a
   timer, e.g. a cron job or a hosted scheduler calling
   `POST /api/alerts/evaluate`, so alerts appear even when nobody imports or
   syncs.
2. **More notification channels.** Slack is covered (see above). Email, or
   per-team Slack channels, would hook in at the same place: `evaluateAlerts`
   hands newly created alerts to `server/notifications/`.

## AI features

The sprint drill-down page can generate an AI health summary using the
Anthropic API. To enable it, set `ANTHROPIC_API_KEY` in `.env`. The key is read
only by the backend and never reaches the browser.

The backend also serves `/api/infer-mapping` and `/api/infer-value-mapping`,
used by **Auto-map columns** on the CSV import screen. A name-based heuristic
makes a first guess at the column mapping (no API call), then that guess,
the headers and 5 sample rows go to Claude, which confirms, corrects or
improves every field — not just the ones the heuristic was unsure about — and
returns a confidence (high/medium/low) and a one-sentence plain-English reason
for each. The same confirm step runs again once you reach the status/type
value screen, this time over the raw values found in the file. An info icon
next to each field and value shows what it means, what it matched, and why.
You review everything, and can change any of it, before importing. If the AI
call fails (no key, network error, etc.), the screen falls back to the
heuristic's guess alone with an inline note, rather than blocking the import.
**Map manually** skips AI entirely and uses the name-based heuristic alone.

Everything works without an API key except those two AI features. Everything
**requires the backend and database**, since sprint data no longer lives in
the browser.

## Upgrading from the localStorage version

Data that earlier versions saved in the browser isn't migrated automatically.
Re-import your CSVs once: the merge rules above produce the same result.
Bookmarked team and sprint URLs change from names to ids
(`/team/:teamId/sprint/:sprintId`).

## Scripts

```bash
npm run dev            # frontend (Vite)
npm run server         # backend (Express)
npm run dev:all        # both
npm run db:local       # local PGlite Postgres on :54329 (data in .pglite/)
npm run db:migrate     # apply migrations (prisma migrate deploy)
npm run db:migrate:dev # create a new migration from schema changes
npm run db:studio      # browse the database
npm run db:backfill-periods # rebuild kanban teams' reporting periods
npm test               # backend unit tests
npm run build          # production build
npm run lint           # lint
```
