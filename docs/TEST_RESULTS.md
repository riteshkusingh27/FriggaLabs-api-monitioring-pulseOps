# Test and build results

The recorded integration and build verification ran on **16 December 2026** in the local Windows workspace with Docker MongoDB. The Vitest command enabled the two MongoDB-backed integration cases and used temporary databases and ephemeral HTTP ports.

| Check | Observed result |
| --- | --- |
| Vitest with MongoDB integration enabled | **83 passed across 11 files**, exit code 0 |
| Vite production build | **Passed**, exit code 0 |
| Browser walkthrough | In the Milestone 6 verification, headless Chrome exercised all five pages, checked a 390 px viewport, and verified registration, mutation refreshes, polling, loading and retry states, and a real demo outage and recovery. |

![Rendered Vitest and Vite command output from the recorded verification run](screenshots/testing/submission-checks.png)

## What the suite covers

- Request validation, monitor CRUD and pause/resume, approved destinations, CORS, and development-only demo mode changes.
- Native HTTP success, HTTP failure, timeout, and redirect handling against controlled local fixtures.
- Worker concurrency, per-monitor overlap prevention, persistence retries, and shutdown.
- MongoDB-backed incident detection, deduplication, recovery after recreating the worker, and retained history after monitor deletion.
- MongoDB-backed uptime, successful latency, exact P95, incident timing and MTTR, empty history, and ranges containing only failures.

## Reproduce

```powershell
docker compose up -d mongodb
$env:PULSEOPS_TEST_MONGODB_URI = 'mongodb://127.0.0.1:27017'
npm.cmd exec --workspace server -- vitest run --testTimeout=15000 --maxWorkers=2
Remove-Item Env:PULSEOPS_TEST_MONGODB_URI
npm.cmd run build
```

Without `PULSEOPS_TEST_MONGODB_URI`, `npm.cmd test` runs the standard suite and skips the MongoDB-specific cases. The integration fixtures use a unique database and clean up their test records.

## Fixes and limits

Milestone 6 fixed browser-origin handling, an integration fixture port collision, and missing chart points in sparse data. The reproduced failures and checks are recorded below. The browser evidence is a smoke run and the repository contains no measured coverage percentage or load benchmark. The worker operates in one backend process. [Operating limits](../README.md#limitations-and-submission-status)

## Preserved debugging evidence

| Priority | Finding and root cause | Correction and regression check |
| --- | --- | --- |
| High | Express had no browser origin policy. Approved cross-origin dashboards received an ordinary Express OPTIONS response, and the API never checked browser origins before dispatching requests. | Mount exact-origin validation and supported CORS preflights before API routes. Keep local demo mode changes restricted to local browser origins. The approved preflight regression initially returned HTTP 200 instead of HTTP 204. [Express app](../server/src/app.js) · [Origin middleware](../server/src/middleware/browser-origins.js) · [Demo mode handler](../demo-api/src/app.js) |
| Medium | The incident integration fixture used port 4000, which is occupied whenever the development demo is running. | Let the fixture select an ephemeral port and map authorized demo URLs to it at the test-only fetch boundary. The unchanged fixture reproduced `EADDRINUSE` alongside the live demo. [Incident integration test](../server/test/incidents.integration.test.js) |
| Medium | The chart enabled dots only when the entire series contained one observation. With multiple observations separated by missing buckets, isolated samples produced neither visible line segments nor dots. | Draw dots for recorded values while keeping lines disconnected across missing buckets. Verify with an isolated history containing separated samples. [HistoryChart](../client/src/components/charts.jsx) |

Headless Chrome exercised all five pages against isolated Express, MongoDB, and demo instances. The run verified automatic dashboard polling, loading and error states with a successful retry, empty history, validation and monitor mutations, exact P95 display, sparse chart points, a real demo outage and recovery, and a 390 px viewport. Deletion retained incident history. Earlier browser harness attempts timed out during navigation or failed while intercepting a request. The completed run used controlled backend responses for its loading and error checks.


## Engineering investigation

**Code0 status.** The following are findings from source inspection and proposed designs. Both changes and their regression tests are reserved for genuine Code0-assisted development.

### Deleting a monitor leaves open outages in active statistics

**Trace.** `remove` deletes the monitor configuration and deliberately retains health checks. `summarizeIncidents` counts each `OPEN` observation with no matching `RECOVER` as active. It applies no current-monitor existence filter. The incident list also filters by recovery before joining monitor names. A deleted monitor can therefore still appear as open and inflate the dashboard's active count. [Monitor deletion](../server/src/services/monitors.js#L82) · [Incident reads and summary](../server/src/services/incident-history.js#L57)

**Proposed behavior.** Preserve historical rows and incident detail under the original opening ID, but exclude openings for deleted monitors from current active totals and active-list views. Use a shared eligibility rule for both reads so the dashboard number and list agree. Keep genuine recovery events and MTTR calculations tied to successful probes.

**Trade-offs.** A query-time monitor lookup avoids rewriting retained events or introducing an extra write during deletion. A separate retirement event could explicitly record when a monitor was removed, but would add a write and require a new lifecycle and analytics policy. Preserve pause semantics separately, since a paused monitor still exists.

**Regression cases.** Open an incident, delete its monitor, then verify the dashboard active count and active list decrease while detail and unfiltered history still show the opening. Verify deletion creates no `RECOVER` event and leaves MTTR unchanged. Also cover pausing an open monitor, deleting after a true recovery, and a late observation from a check started before deletion.

### Replacing a URL can carry the prior target's state forward

**Trace.** `update` validates the replacement URL and updates the same MongoDB monitor ID. The worker and monitor snapshots find the latest observation by that ID alone. Incident lookup during recovery also uses the same monitor ID. A first failure against the new target can inherit a prior failure streak, and a first success can produce a recovery for the previous target's outage. The schedule-write comparison protects against overwriting a changed configuration, while observations are still retained by monitor ID. [Monitor update](../server/src/services/monitors.js#L57) · [Latest observation and schedule comparison](../server/src/services/monitor-check-store.js#L17) · [Probe lifecycle](../server/src/workers/monitor-worker.js#L24)

**Proposed behavior.** Persist a target revision that changes atomically only when the canonical URL changes. Capture that revision on each observation, read the current status and open incident within the matching revision, and schedule the replacement promptly when enabled. Show no current observations as `PENDING`. Preserve prior revisions for history, and exclude superseded openings from current active counts without fabricating service recovery. Treat missing revisions on existing records as the initial revision. Scope late observations and conditional schedule writes to the revision used to start their probe.

**Trade-offs.** Revisions preserve the monitor ID, links, and history, but require schema and index changes and explicit API semantics for current versus historical metrics. Creating a fresh monitor ID on URL replacement simplifies state separation and changes the edit and navigation contract. Deleting old history would remove evidence needed for the assessment.

**Regression cases.** Replace a target at failure streak two, then verify the replacement's first failure is only its first failure. Replace a target with an open incident, then verify a successful check on the new URL does not resolve the old opening. Verify a normalized same-URL edit preserves state, a genuine replacement starts pending, a result in flight retains the old revision, and a worker restart reads the current revision correctly.

## Submission hygiene

The earlier submission audit found no committed environment files or credential-pattern matches across the five revisions it inspected. Both environment examples and the dependency lockfile are tracked. Ignore rules cover real environment files, dependencies, build output, and coverage. Application images show local demo data. [README](../README.md) · [Code0 evidence status](AI_USAGE.md)
