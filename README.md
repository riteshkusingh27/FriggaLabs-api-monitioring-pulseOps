# PulseOps

PulseOps is a service reliability and incident monitoring platform for the **Frigga Cloud Labs Software Developer Intern technical assessment**. It helps developers see when an HTTP endpoint starts failing, how long the outage lasts, and when it recovers.

[Features](#features) · [Run locally](#run-locally) · [Demo](#demo) · [Verification](#verification) · [Limitations and submission status](#limitations-and-submission-status)

![PulseOps dashboard with monitor counts, response time, and uptime calculated from local demo checks](docs/screenshots/application/dashboard-overview.png)

## Features

- Register, search, edit, pause, resume, and delete monitors. Configure the interval, timeout, and failure threshold, or run a manual check.
- An Express worker probes approved URLs, records HTTP status and latency, opens an incident at the failure threshold, and resolves it on a successful check. Scheduled and manual checks share a process-local concurrency limit.
- The React dashboard displays uptime, average and P95 latency, check history, and incidents. The local Demo Playground can return HTTP 503 or delay a response to exercise timeout handling.

| Area | Implementation |
| --- | --- |
| Dashboard | React, Vite, Tailwind CSS, React Router, TanStack Query, and Recharts in `client/` |
| API and worker | Node.js, Express, Zod, Mongoose, and Undici in `server/` |
| Local demo | Express health and mode endpoints in `demo-api/` |
| Database and tests | MongoDB 8 in `compose.yaml`, with Vitest and Supertest suites in `server/test/` |

[Architecture, database, and design decisions](docs/ARCHITECTURE.md) · [API reference](docs/API_REFERENCE.md) · [Monitor details screenshot](docs/screenshots/application/monitor-details.png)

## Run locally

Use Node.js **22.13 or later**, npm, and a running Docker Engine with Docker Compose. Run these commands from the repository root in PowerShell. On macOS or Linux, use `npm` in place of `npm.cmd` and your shell's equivalent file-copy commands.

```powershell
npm.cmd ci
if (-not (Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
if (-not (Test-Path client/.env)) { Copy-Item client/.env.example client/.env }
docker compose up -d mongodb
docker compose exec -T mongodb mongosh --quiet --eval 'db.adminCommand({ ping: 1 })'
```

The MongoDB ping should return `ok: 1`. As a standalone Docker alternative, use this command with port 27017 available.

```powershell
docker run -d --name pulseops-mongodb -p 127.0.0.1:27017:27017 -v pulseops-mongodb-data:/data/db mongo:8
docker exec pulseops-mongodb mongosh --quiet --eval 'db.adminCommand({ ping: 1 })'
```

| Environment setting | Default or purpose |
| --- | --- |
| `server/.env` · `PORT` | `3000` |
| `server/.env` · `MONGODB_URI` | `mongodb://127.0.0.1:27017/pulseops` |
| `server/.env` · `MONITOR_ALLOWED_URLS` | Exact approved endpoint URLs as a JSON array. Defaults to `[]`. |
| `server/.env` · `CORS_ALLOWED_ORIGINS` | Additional exact browser origins as a JSON array. Defaults to `[]`. |
| `server/.env` · `MONITOR_CONCURRENCY` and `MONITOR_POLL_MS` | Five concurrent jobs and a 1,000 ms polling interval |
| `client/.env` · `VITE_API_BASE_URL` and `PULSEOPS_API_PROXY_TARGET` | `/api` and `http://127.0.0.1:3000` |

Add `http://127.0.0.1:4000/health` to the existing `MONITOR_ALLOWED_URLS` array before starting the backend if you plan to use the demo. Start each service in its own terminal.

| Service | Command | Default address |
| --- | --- | --- |
| Backend and monitoring worker | `npm.cmd run dev:server` | [API health](http://127.0.0.1:3000/api/health) |
| Dashboard | `npm.cmd run dev:client` | [PulseOps](http://127.0.0.1:5173/) |
| Optional demo API | `npm.cmd run dev:demo` | [Demo health](http://127.0.0.1:4000/health) |

Use Vite's printed address if it selects another port, and add that exact origin to `CORS_ALLOWED_ORIGINS` before restarting the backend.

## Demo

Register the approved local demo URL and wait for a successful scheduled check. In **Demo Playground**, switch to **HTTP 503**, let failures reach the monitor threshold, then switch to **Healthy** and watch the same incident resolve. The walkthrough includes API commands, a timeout check, and steps to confirm a single incident across repeated failures. [Demo guide](docs/DEMO_GUIDE.md)

## Verification

```powershell
$env:PULSEOPS_TEST_MONGODB_URI = 'mongodb://127.0.0.1:27017'
npm.cmd exec --workspace server -- vitest run --testTimeout=15000 --maxWorkers=2
Remove-Item Env:PULSEOPS_TEST_MONGODB_URI
npm.cmd run build
```

[Test results, debugging evidence, and final checks](docs/TEST_RESULTS.md)

## Limitations and submission status

- PulseOps is designed for trusted local evaluation with one monitoring-worker process per database. A public multi-user deployment would need authentication and authorization.
- Uptime measures recorded probes. Latency and P95 use successful checks. The demo shares one mode across its 50 health paths.
- Stored history survives monitor deletion and has no automated retention policy. Observations awaiting their first successful database write are held in memory and can be lost on process exit.
- Deleting a monitor can leave its open incident in active totals. Replacing a monitored URL can inherit the original endpoint's failure streak or state. The proposed fixes and regression tests are reserved for genuine Code0 development. [Engineering investigation](docs/TEST_RESULTS.md#engineering-investigation)
- Codex assisted with implementation, tests, and documentation. The assignment requires three to five genuine Code0 activities, and the repository currently contains zero verified activities. [AI development log](docs/AI_USAGE.md)

## Author

Ritesh Kumar Singh
