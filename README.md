# PulseOps

<<<<<<< HEAD
**HTTP endpoint monitoring, reliability analytics, and automated incident recovery.**
=======
PulseOps is a service reliability and incident monitoring platform . It helps developers see when an HTTP endpoint starts failing, how long the outage lasts, and when it recovers.
>>>>>>> d0428e81704a6d7b70fabee5bf66f881ecfb76b6

PulseOps periodically checks approved HTTP endpoints, tracks uptime and response times, and opens an incident when an endpoint reaches its configured failure threshold. The next successful check resolves the outage. The React dashboard shows current service health, reliability trends, and incident timelines backed by MongoDB.

## Contents

- [Features](#what-you-can-do)
- [Architecture](#architecture)
- [Technology stack and project layout](#technology-stack-and-project-layout)
- [Windows setup](#windows-setup)
- [Outage and recovery demo](#demonstrate-an-outage-and-recovery)
- [API and reliability metrics](#api-and-reliability-metrics)
- [Tests and build](#test-and-build)
- [Operational limits](#operational-limits)
- [Author](#author)

![PulseOps overview with live demo monitor counts, a response-time chart, uptime, and incident metrics](docs/screenshots/application/dashboard-overview.png)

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

[Architecture details](docs/ARCHITECTURE.md) | [Lifecycle diagrams](docs/ARCHITECTURE.md#architecture-diagrams) | [Database design](docs/ARCHITECTURE.md#database-design)

## Technology stack and project layout

| Path | Responsibility |
| --- | --- |
| `client/` | React, Vite, Tailwind CSS, React Router, TanStack Query, and Recharts |
| `server/` | Node.js, Express, Zod validation, Mongoose, Undici monitoring worker, Vitest, and Supertest |
| `demo-api/` | Local Express service with healthy, unavailable, and slow response modes |
| `docs/` | Architecture, API references, verification instructions, and AI development log |
| `compose.yaml` | MongoDB 8 with a named volume and a loopback port binding |

## Windows setup

Install **Node.js 22.13 or later** with npm and **Docker Desktop for Windows** with Docker Compose. Start Docker Desktop and run the commands below in PowerShell.

### 1. Clone the repository and install dependencies

```powershell
git clone https://github.com/riteshkusingh27/api-monitioring-pulseOps.git
cd api-monitioring-pulseOps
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

Open the API health URL to confirm the backend can reach MongoDB, then open the dashboard and follow the demo below. The API accepts the local development frontend on port 5173 by default. If Vite selects a different port, add its printed origin to `CORS_ALLOWED_ORIGINS` and restart the API. For example, use `CORS_ALLOWED_ORIGINS='["http://127.0.0.1:5174"]'`.

## Demonstrate an outage and recovery

1. In **Monitors**, register `http://127.0.0.1:4000/health` with a **5-second interval**, a **1,500 ms timeout**, and a **failure threshold of 3**.
2. Wait for a scheduled check or click **Run check**. The monitor becomes **Operational** after its first HTTP 200 response.
3. In **Demo Playground**, select **HTTP 503**. Watch the first two failed checks turn the monitor **Degraded**. The third turns it **Down** and opens an incident. Further failures stay under the same incident.
4. Select **Healthy**. The next successful check sets the monitor back to **Operational** and resolves the incident. Open **Incidents** to see the detection time, recovery time, and outage duration.
5. To exercise a timeout, select **Timeout**. The demo delays its response by eight seconds, so the worker records a timeout after 1,500 ms. Switch back to **Healthy** when finished.

The demo serves 50 health paths, `/health` and `/health/01` through `/health/49`. Each path needs a separate allowlist entry. A mode change affects all demo paths. [Demo API modes and controls](docs/API_REFERENCE.md#standalone-demo-api)

[Full demo walkthrough with API commands](docs/DEMO_GUIDE.md)

## API and reliability metrics

| Endpoint | What it returns or does |
| --- | --- |
| `GET /api/dashboard?range=24h` | Service counts, reliability metrics, incident summary, and chart data |
| `GET /api/monitors` · `POST /api/monitors` | Search and list monitors, or register a monitor |
| `GET /api/monitors/:id` · `PATCH /api/monitors/:id` · `DELETE /api/monitors/:id` | Read, update, or delete a monitor |
| `PATCH /api/monitors/:id/status` · `POST /api/monitors/:id/check` | Pause or resume monitoring, or run a manual check |
| `GET /api/monitors/:id/metrics` · `GET /api/monitors/:id/checks` | Per-monitor analytics and recorded observations |
| `GET /api/incidents` · `GET /api/incidents/:id` · `GET /api/monitors/:id/incidents` | Global incident history, incident details, and per-monitor incidents |

Uptime is successful checks divided by all recorded checks in the selected window. Average latency and P95 use successful checks, and P95 is the exact nearest-rank percentile. Mean time to resolve uses incident durations for recoveries recorded in the window. Unavailable metrics are returned as `null`. [Metric definitions](docs/API_REFERENCE.md#metric-definitions)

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

[Test results and verification details](docs/TEST_RESULTS.md)

## Operational limits

- The worker runs in one backend process. The local monitor management API has no authentication.
- MongoDB retains health check and incident history after monitor deletion. Measurements awaiting their first database write can be lost on process exit.
- Deleting a monitor can leave its open incident in active totals. Replacing a URL can carry the previous target's failure streak forward. [Known behaviors and proposed fixes](docs/TEST_RESULTS.md#engineering-investigation)

## Author

Ritesh Kumar Singh
