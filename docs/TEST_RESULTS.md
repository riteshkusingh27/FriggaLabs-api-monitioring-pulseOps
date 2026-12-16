# Test and build results

Verified on **16 December 2026** in the local Windows workspace with Docker MongoDB. The Vitest command enabled the two MongoDB-backed integration cases and used temporary databases and ephemeral HTTP ports.

| Check | Observed result |
| --- | --- |
| Vitest with MongoDB integration enabled | **83 passed across 11 files**, exit code 0 |
| Vite production build | **Passed**, exit code 0 |
| Browser walkthrough | In the Milestone 6 verification, headless Chrome exercised all five pages, checked a 390 px viewport, and verified registration, mutation refreshes, polling, loading and retry states, and a real demo outage and recovery. [Browser verification](milestone-6-review.md#verification-commands) |

![Captured Vitest and Vite command output for the submission run](screenshots/testing/submission-checks.png)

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

Milestone 6 fixed browser-origin handling, an integration fixture port collision, and missing chart points in sparse data. The review records the reproduced failures and their regression checks. The browser evidence is a smoke run and the repository contains no measured coverage percentage or load benchmark. The worker operates in one backend process. [Milestone 6 review](milestone-6-review.md) · [Operating limits](KNOWN_LIMITATIONS.md)
