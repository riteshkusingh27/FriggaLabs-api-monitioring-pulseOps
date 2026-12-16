# PulseOps

**Service reliability and incident monitoring for the Frigga Cloud Labs Software Developer Intern technical assessment.**

PulseOps checks approved HTTP endpoints, records their availability and response times, and opens an incident when a service reaches its configured failure threshold. It resolves the incident on the next successful check. The React dashboard shows current service health, historical reliability, and incident timelines from MongoDB.

## Contents

- [Problem and features](#the-problem)
- [Architecture](#architecture)
- [Technology stack and project layout](#technology-stack-and-project-layout)
- [Run locally](#run-locally)
- [Outage and recovery demo](#demonstrate-an-outage-and-recovery)
- [API and reliability metrics](#api-and-reliability-metrics)
- [Tests and build](#test-and-build)
- [AI-assisted development](#ai-assisted-development)
- [Known limitations and submission status](#known-limitations-and-submission-status)
- [Author](#author)

![PulseOps overview with live demo monitor counts, a response-time chart, uptime, and incident metrics](docs/screenshots/application/dashboard-overview.png)

## The problem

When a service begins returning errors or responding slowly, a developer needs to know whether failures are isolated, when an outage started, and when it recovered. PulseOps captures these events automatically and keeps the observations available for follow-up.

## What you can do

- Register, search, filter, edit, pause, resume, and delete monitors. Run a check manually from the dashboard.
- Configure each monitor's check interval, request timeout, and consecutive-failure threshold.
- Review uptime, average and P95 latency, and availability history over 24-hour, 7-day, or 30-day windows. Inspect recent checks and incident history for each service.
- Use the local Demo Playground to produce an HTTP 503 or a timeout and watch the worker record the outage and recovery.

![PulseOps monitor details showing endpoint settings, availability history, latency, and recent checks](docs/screenshots/application/monitor-details.png)

The screenshots show the running dashboard with data collected from the local demo API.

## Architecture

```mermaid
flowchart LR
    UI["React dashboard"] --> API["Express API"]
    API --> DB[("MongoDB")]
    API -->|"Starts and triggers checks"| Worker["Monitoring worker"]
    Worker -->|"HTTP GET"| Targets["Approved endpoints, including the demo API"]
    Worker -->|"Stores observations and incident events"| DB
```

The backend is a Node.js modular monolith. Express serves the API and starts one background worker, which keeps checking endpoints while the browser is closed. Scheduled and manual checks share a concurrency limit and a per-monitor lock. The worker validates approved URLs and connection addresses and disables automatic redirects. Incident history is reconstructed from opening and recovery events in the health check collection.

[Architecture details](docs/ARCHITECTURE.md) · [Lifecycle and database diagrams](docs/diagrams/README.md) · [Database design](docs/DATABASE_DESIGN.md)

## Technology stack and project layout

| Path | Responsibility |
| --- | --- |
| `client/` | React, Vite, Tailwind CSS, React Router, TanStack Query, and Recharts |
| `server/` | Node.js, Express, Zod validation, Mongoose, Undici monitoring worker, Vitest, and Supertest |
| `demo-api/` | Local Express service with healthy, unavailable, and slow response modes |
| `docs/` | Architecture, API references, verification instructions, and AI development log |
| `compose.yaml` | MongoDB 8 with a named volume and a loopback port binding |

## Run locally

Use **Node.js 22.13 or later**, **npm**, and a running **Docker Engine** with **Docker Compose**. The commands below use PowerShell and run from the repository root. On macOS or Linux, use `npm` in place of `npm.cmd`.

### 1. Install packages and copy the environment templates

```powershell
npm.cmd ci
if (-not (Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
if (-not (Test-Path client/.env)) { Copy-Item client/.env.example client/.env }
```

| Setting | Default | Purpose |
| --- | --- | --- |
| `server/.env` · `PORT` | `3000` | Local Express API port |
| `server/.env` · `MONGODB_URI` | `mongodb://127.0.0.1:27017/pulseops` | Database connection |
| `server/.env` · `MONITOR_ALLOWED_URLS` | `[]` | JSON array of exact URLs that can be monitored |
| `server/.env` · `CORS_ALLOWED_ORIGINS` | `[]` | Additional approved browser origins as a JSON array |
| `server/.env` · `MONITOR_CONCURRENCY` | `5` | Maximum simultaneous monitoring jobs |
| `server/.env` · `MONITOR_POLL_MS` | `1000` | Worker polling interval in milliseconds |
| `client/.env` · `VITE_API_BASE_URL` | `/api` | API path used by the dashboard |
| `client/.env` · `PULSEOPS_API_PROXY_TARGET` | `http://127.0.0.1:3000` | Backend target for the Vite development proxy |

To try the demo, add its exact health URL to the array in `server/.env` before starting the backend. Keep any existing approved URLs in the same array.

```dotenv
MONITOR_ALLOWED_URLS='["http://127.0.0.1:4000/health"]'
```

### 2. Start MongoDB with Docker

Docker runs MongoDB. The backend, frontend, and optional demo service run as local Node.js processes.

```powershell
docker compose up -d mongodb
docker compose exec -T mongodb mongosh --quiet --eval 'db.adminCommand({ ping: 1 })'
```

Continue when the ping returns `ok: 1`. The Compose configuration publishes MongoDB to `127.0.0.1:27017` and stores its data in a named volume. To stop MongoDB while retaining the data, run `docker compose stop mongodb`.

#### Start MongoDB with `docker run`

For a standalone MongoDB container, start it with port `27017` available. The same `MONGODB_URI` works with this setup.

```powershell
docker run -d --name pulseops-mongodb -p 127.0.0.1:27017:27017 -v pulseops-mongodb-data:/data/db mongo:8
docker exec pulseops-mongodb mongosh --quiet --eval 'db.adminCommand({ ping: 1 })'
```

Use `docker stop pulseops-mongodb` to stop the container and `docker start pulseops-mongodb` to resume it later.

### 3. Start the application

Open a separate terminal for each command and run it from the repository root.

| Service | Command | Local address |
| --- | --- | --- |
| Backend and worker | `npm.cmd run dev:server` | [API health check](http://127.0.0.1:3000/api/health) |
| React dashboard | `npm.cmd run dev:client` | [PulseOps dashboard](http://127.0.0.1:5173/) |
| Optional demo API | `npm.cmd run dev:demo` | [Demo endpoint](http://127.0.0.1:4000/health) |

The API health check returns `{"status":"ok"}` when MongoDB is connected. The API accepts the local development frontend on port 5173 by default. If Vite selects a different port, add its printed origin to `CORS_ALLOWED_ORIGINS` and restart the API. For example, use `CORS_ALLOWED_ORIGINS='["http://127.0.0.1:5174"]'`.

## Demonstrate an outage and recovery

1. In **Monitors**, register `http://127.0.0.1:4000/health` with a **5-second interval**, **1,500 ms timeout**, and **failure threshold of 1**.
2. Wait for a successful check or click **Run check**. The monitor should become **Operational**.
3. In **Demo Playground**, select **HTTP 503**. The endpoint returns Service Unavailable, the worker records a failed check, and **Incidents** shows an open outage. For a timeout demonstration, select **Timeout**. The endpoint delays its response by eight seconds, beyond the configured 1,500 ms timeout.
4. Select **Healthy**. The next successful check returns the monitor to **Operational** and resolves the same incident, including its duration.

The local demo also serves `/health/01` through `/health/49`. Each URL requires an explicit allowlist entry. All demo paths share one mode. [Demo API modes and controls](demo-api/README.md)

[Full demo and incident verification commands](docs/DEMO_GUIDE.md)

## API and reliability metrics

| Endpoint | What it returns or does |
| --- | --- |
| `GET /api/dashboard?range=24h` | Service counts, reliability metrics, incident summary, and chart data |
| `GET /api/monitors` · `POST /api/monitors` | Search and list monitors, or register a monitor |
| `GET /api/monitors/:id` · `PATCH /api/monitors/:id` · `DELETE /api/monitors/:id` | Read, update, or delete a monitor |
| `PATCH /api/monitors/:id/status` · `POST /api/monitors/:id/check` | Pause or resume monitoring, or run a manual check |
| `GET /api/monitors/:id/metrics` · `GET /api/monitors/:id/checks` | Per-monitor analytics and recorded observations |
| `GET /api/incidents` · `GET /api/incidents/:id` · `GET /api/monitors/:id/incidents` | Global incident history, incident details, and per-monitor incidents |

Uptime is successful checks divided by all recorded checks in the selected window. Average latency and P95 use successful checks, and P95 is the exact nearest-rank percentile. Mean time to resolve uses incident durations for recoveries recorded in the window. Unavailable metrics are returned as `null`. [Analytics contract](docs/dashboard.md)

[Complete API reference and response examples](docs/API_REFERENCE.md)

## Test and build

```powershell
npm.cmd test
npm.cmd run build
```

To include the MongoDB-backed integration tests, start MongoDB. The fixtures use temporary databases and dynamically allocated HTTP ports.

```powershell
$env:PULSEOPS_TEST_MONGODB_URI = 'mongodb://127.0.0.1:27017'
npm.cmd exec --workspace server -- vitest run --testTimeout=15000 --maxWorkers=2
Remove-Item Env:PULSEOPS_TEST_MONGODB_URI
```

The submission run passed **83 tests across 11 files** with MongoDB integration enabled. The **Vite production build passed**. [Test results and captured output](docs/TEST_RESULTS.md)

## AI-assisted development

Codex assisted with implementation, debugging, tests, and documentation. **Zero Code0 activities have verified evidence in this repository.** The evidence log lists five candidate activities with placeholders for actual prompts, contributions, verification, and screenshots. The assignment still requires three to five genuine Code0 activities. [AI development and Code0 evidence](docs/AI_USAGE.md)

## Known limitations and submission status

PulseOps is designed for trusted local evaluation with one monitoring worker per database. Uptime represents observed checks. History is retained, and unpersisted measurements can be lost if the process exits. [Known limitations](docs/KNOWN_LIMITATIONS.md) · [Design decisions](docs/DESIGN_DECISIONS.md) · [Submission audit](docs/SUBMISSION_AUDIT.md)

## Author

Ritesh Kumar Singh
