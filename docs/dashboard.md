# Reliability dashboard

The React dashboard reads monitor configuration, recorded health checks, incidents, and analytics from Express. React Router provides the overview, monitors, monitor details, incidents, and development demo routes. TanStack Query polls active views every five seconds and invalidates monitor, dashboard, and incident queries after mutations. Recharts displays hourly or daily history buckets, and the monitor details page shows up to 48 recent check outcomes as availability bars. [TanStack Query polling](https://tanstack.com/query/latest/docs/framework/react/guides/polling)

## Local startup

Run these commands from the repository root in PowerShell.

```powershell
npm.cmd ci
docker compose up -d
if (-not (Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
if (-not (Test-Path client/.env)) { Copy-Item client/.env.example client/.env }
```

For the demo, include the exact URL `http://127.0.0.1:4000/health` in `MONITOR_ALLOWED_URLS` in `server/.env`. Start `npm.cmd run dev:server`, `npm.cmd run dev:client`, and optionally `npm.cmd run dev:demo` in separate terminals. Open the local address printed by Vite.

The client uses `VITE_API_BASE_URL`, which defaults to `/api`. During development Vite forwards that path to `PULSEOPS_API_PROXY_TARGET`, which defaults to `http://127.0.0.1:3000`. If you change the frontend origin, add its exact HTTP or HTTPS origin to the `CORS_ALLOWED_ORIGINS` JSON array in `server/.env` and restart the backend. For a deployment with the default settings, serve the SPA and proxy `/api` on the same origin. Configure history fallback for React Router routes.

Register the local demo endpoint with a short interval, a timeout below eight seconds, and a failure threshold of one. Then use **Demo Playground** to switch the demo to HTTP 503, timeout, or healthy mode. Wait for a scheduled check or use **Run check** on the monitor. The demo changes the endpoint response. The regular worker records the measurements and incident transitions. The production frontend hides the playground, and the standalone demo's control routes require the development launch command.

## API and metric definitions

| Endpoint | Behavior |
| --- | --- |
| `GET /api/dashboard?range=24h` | Live monitor counts, reliability and incident summaries, and history buckets |
| `GET /api/monitors/:id/metrics?range=7d` | Per-monitor metrics, latest state, availability bars, and history buckets |
| `GET /api/monitors?search=status&includeStatus=true` | Literal name or URL search and optional latest check status, timestamp, and latency |
| `POST /api/monitors/:id/check` | Runs through the existing worker and returns when it records a check. Paused or overlapping checks return 409, and full worker capacity returns 429. |

Both analytics endpoints accept rolling 24-hour, 7-day, and 30-day windows. Buckets are aligned to UTC hours for 24 hours and UTC days for the other ranges.

- **Uptime** is successful checks divided by all recorded checks in the range. An empty range returns `null`.
- **Average latency and P95** use successful checks in the range. P95 is the exact nearest-rank value at position `ceil(0.95 × N)` in ascending latency order. A range with zero successful checks returns `null` for both metrics. [MongoDB window document numbering](https://www.mongodb.com/docs/manual/reference/mql/window-functions/documentnumber/)
- **Incidents** report openings and recoveries by their event times within the range. Active incidents reflect current unresolved history. Mean time to resolve averages durations for incidents recovered within the range and returns `null` when none qualify.
- **Monitor counts** reflect the current inventory. Paused monitors are counted separately from enabled monitor states. Global reliability and incidents include retained observations from deleted monitors.

## Verification

Run `npm.cmd run build` and `npm.cmd test`. Use the integration fixture to include MongoDB-backed analytics, manual checks, and incident history tests. It starts its test HTTP endpoints on ephemeral ports.

```powershell
$env:PULSEOPS_TEST_MONGODB_URI = 'mongodb://127.0.0.1:27017'
npm.cmd exec --workspace server -- vitest run --testTimeout=15000 --maxWorkers=2
Remove-Item Env:PULSEOPS_TEST_MONGODB_URI
```

Milestone 5 verification passed all 71 tests with MongoDB enabled and passed the production build. A Chrome smoke test registered a real demo monitor, verified its chart and availability bars, switched the demo to HTTP 503 and back, and observed the incident resolve. The overview and monitor list also fit a 390 px viewport.
