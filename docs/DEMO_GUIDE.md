# Demonstration guide

This walkthrough uses scheduled checks and the local demo API to show a complete incident lifecycle. Demo mode changes affect all registered demo paths. Select a new monitor name and use its ID to distinguish the walkthrough incident from earlier runs.

## Start the stack

From the repository root, install packages and start Docker MongoDB.

```powershell
npm.cmd ci
if (-not (Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
if (-not (Test-Path client/.env)) { Copy-Item client/.env.example client/.env }
docker compose up -d mongodb
docker compose exec -T mongodb mongosh --quiet --eval 'db.adminCommand({ ping: 1 })'
```

Ensure `server/.env` includes `http://127.0.0.1:4000/health` in `MONITOR_ALLOWED_URLS`. Start each command in a separate terminal.

```powershell
npm.cmd run dev:server
npm.cmd run dev:client
npm.cmd run dev:demo
```

Open [PulseOps](http://127.0.0.1:5173/) and check the three local services.

```powershell
$api = 'http://127.0.0.1:3000/api'
$demo = 'http://127.0.0.1:4000'
Invoke-RestMethod "$api/health"
Invoke-RestMethod -Method Post -Uri "$demo/mode" -ContentType 'application/json' -Body '{"mode":"healthy"}'
Invoke-RestMethod "$demo/health"
```

## Frontend proxy and deployment settings

The client uses `VITE_API_BASE_URL`, which defaults to `/api`. During development Vite forwards that path to `PULSEOPS_API_PROXY_TARGET`, which defaults to `http://127.0.0.1:3000`. If you change the frontend origin, add its exact HTTP or HTTPS origin to the `CORS_ALLOWED_ORIGINS` JSON array in `server/.env` and restart the backend. For a deployment with the default settings, serve the SPA and proxy `/api` on the same origin. Configure history fallback for React Router routes.

## Register a monitor and confirm a successful scheduled check

Choose one registration method. In the dashboard, open **Monitors** and register the loopback endpoint with a five-second interval, 1,500 ms timeout, and threshold of three. For the terminal walkthrough, the following request creates the monitor and saves its ID.

```powershell
$config = @{
  name = 'Assignment demo'
  url = 'http://127.0.0.1:4000/health'
  intervalSeconds = 5
  timeoutMs = 1500
  failureThreshold = 3
} | ConvertTo-Json
$monitor = (Invoke-RestMethod -Method Post -Uri "$api/monitors" -ContentType 'application/json' -Body $config).data
$monitorUrl = "$api/monitors/$($monitor._id)"
Invoke-RestMethod "$monitorUrl/checks?limit=5"
```

Wait for a scheduled HTTP 200 check. The monitor details page should show **Operational** and at least one passed check. Review the check response for `success: true` and `statusCode: 200`.

## Open and observe one outage

Switch to **HTTP 503** in the Demo Playground or send the mode request.

```powershell
Invoke-RestMethod -Method Post -Uri "$demo/mode" -ContentType 'application/json' -Body '{"mode":"unavailable"}'
Invoke-RestMethod "$monitorUrl/checks?limit=5"
Invoke-RestMethod "$monitorUrl/incidents?status=OPEN"
```

Observe the next three failed checks. The first two produce `DEGRADED`, and the third produces `DOWN` and opens an incident. Repeat the open-incident query after additional failed checks. The result should still have `meta.total` equal to one. Save the opening ID.

```powershell
$open = (Invoke-RestMethod "$monitorUrl/incidents?status=OPEN").data[0]
$open._id
```

## Recover and view history

Switch to **Healthy** and wait for the scheduled check. Query the same opening ID and inspect the latest metrics.

```powershell
Invoke-RestMethod -Method Post -Uri "$demo/mode" -ContentType 'application/json' -Body '{"mode":"healthy"}'
Invoke-RestMethod "$api/incidents/$($open._id)"
Invoke-RestMethod "$monitorUrl/checks?limit=5"
Invoke-RestMethod "$monitorUrl/metrics?range=24h"
```

The incident becomes `RESOLVED` with `recoveredAt`, `recoveryCheckId`, and `durationMs`. The latest check returns to `UP` with a zero failure streak. On the dashboard, review the availability bars beside the successful response-time buckets. To exercise a timeout separately, select **Timeout**. The demo delays for eight seconds and the 1,500 ms timeout causes a failed observation without an HTTP status code. Return the demo to **Healthy** after the check.

## Demo paths and mode

The service starts in healthy mode. The demo development command enables switching via the dashboard or the standalone mode endpoint. The ordinary start command keeps mode controls disabled. The base health endpoint and paths /health/01 through /health/49 share one mode. Each URL requires separate approval in the server allowlist. [Demo API contract](API_REFERENCE.md#standalone-demo-api)

## Run automated verification

With Docker MongoDB running, execute the commands in [Test results](TEST_RESULTS.md). The integration suite starts its own HTTP fixture on an ephemeral port and uses isolated temporary databases.
