# PulseOps

PulseOps is a service reliability and incident monitoring platform for the Frigga Cloud Labs technical assessment. Phase 1 provides the React shell, the Express health endpoint, and a MongoDB connection.

The monitor management API supports creating, listing, editing, pausing, resuming, and deleting monitor configurations. [API setup and request examples](docs/monitor-api.md)

The background worker probes approved endpoints and records results in MongoDB. The standalone demo API can simulate a healthy endpoint, HTTP 503, and a timeout. [Worker setup and verification](docs/monitoring-engine.md)

PulseOps opens an incident when the configured failure threshold is reached and automatically resolves it on recovery. [Incident and check history API](docs/incident-api.md)

The React dashboard provides monitor management, reliability analytics, incident history, and a development demo playground. [Dashboard startup, metrics, and verification](docs/dashboard.md)

## Local setup

Use Node.js 22.13 or later, npm, and a running Docker Engine with Docker Compose. Run the following commands from the repository root in PowerShell.

```powershell
npm.cmd ci
if (-not (Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
docker compose up -d --wait
npm.cmd run dev:server
```

The example configuration uses the local MongoDB container and serves the API on port 3000. In a second terminal, run `npm.cmd run dev:client` and open the URL Vite prints.

## Verify Phase 1

```powershell
npm.cmd test
npm.cmd run build
curl.exe -i http://127.0.0.1:3000/api/health
```

The health endpoint returns HTTP 200 with `{"status":"ok"}` once the API is connected to MongoDB. With the API still running, stop MongoDB with `docker compose stop mongodb` and repeat the request until it returns HTTP 503 with `{"status":"unavailable"}`. Start MongoDB again with `docker compose up -d --wait` and repeat the request until it returns HTTP 200. Connection state changes can take a few seconds to appear. To verify initial connection failure, stop both processes, then run `npm.cmd start` while MongoDB is stopped and confirm that startup exits with code 1. Restore MongoDB with the same Compose command.

Phase 1 verification on 15 December 2026 passed all five backend tests and the Vite production build. The Vite development server served the PulseOps page and its React entry. With Docker MongoDB, the same running API returned 200, 503 during the outage, and 200 after recovery. A separate API process launched during the outage exited with code 1 before listening.

See the [architecture notes](docs/architecture.md) for the source layout.

## Code0 usage

The five activities reserved for the Code0 VS Code extension cover MongoDB schema design and indexing, asynchronous monitoring engine development, incident detection and recovery, debugging and refactoring, and automated testing and edge-case validation.

The log currently contains zero verified Code0 activities. Debugging and refactoring is the next handoff. The AI development log records the milestone, actual prompt, contribution, independent verification, corrections, and outcome for each activity as evidence becomes available. [AI development log](docs/AI_USAGE.md)
