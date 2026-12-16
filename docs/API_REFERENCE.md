# API reference

The Express API listens at `http://127.0.0.1:3000` by default. The separate demo API listens at `http://127.0.0.1:4000`. The IDs and timestamps in the response examples are illustrative.

## Request conventions

- Path IDs and the `monitorId` query parameter accept 24 hexadecimal characters.
- Paginated endpoints accept integer `page` and `limit` values, defaulting to 1 and 20. The maximum `limit` is 100. Boolean query values are `true` or `false`.
- Analytics accepts `range=24h`, `7d`, or `30d` and defaults to `24h`. Incident status and health state filters are case-insensitive.
- JSON monitor bodies have a 16 KB limit. Validated objects reject unknown fields. Send `Content-Type: application/json` for requests with a JSON body.
- The server accepts browser origins at the local frontend's default port, the API's loopback origin, and any additional exact origins configured in `CORS_ALLOWED_ORIGINS`. Approved `OPTIONS /api/*` preflights return `204`. Rejected origins, methods, or request headers return `403`. The supported preflight request header is `Content-Type`.

## Configure approved endpoints

Set `MONITOR_ALLOWED_URLS` in `server/.env` to a JSON array of exact URLs and restart the API. The default is an empty array. Replace the example public URL with one approved for your environment.

```dotenv
MONITOR_ALLOWED_URLS='["https://status.example.com/health","http://127.0.0.1:4000/health"]'
```

The allowlist compares canonical URLs, including the port, path, and query string. Public targets use HTTP or HTTPS and DNS hostnames. The loopback exceptions are `http://127.0.0.1:4000/health` and its numbered paths `/health/01` through `/health/49`. Each requires an explicit entry. A create, URL update, or resume request for an unapproved target receives HTTP 403. Monitor management sends no outbound probes.

The worker rechecks the current allowlist before each probe. Its dispatcher validates all resolved addresses for public names and passes the validated addresses directly to the connector. Fetch uses manual redirect handling and records any 3xx response as an HTTP failure. [Monitoring engine details](ARCHITECTURE.md#worker-execution-and-persistence)

## Endpoint catalog

Unless specified, requests have an empty body and accept no query parameters.

| Method and path | Inputs | Success and specific errors |
| --- | --- | --- |
| `GET /api/health` | None | `200` with `{"status":"ok"}` or `503` with `{"status":"unavailable"}` when MongoDB is disconnected. |
| `GET /api/dashboard` | `range` | `200` with [analytics](#analytics) and current monitor counts. `400` for an invalid range. |
| `POST /api/monitors` | [Monitor configuration](#monitor-configuration) | `201` with monitor data and a `Location` header. `400` for invalid input or `403` for an unapproved URL. |
| `GET /api/monitors` | `page`, `limit`, `enabled`, `search`, `includeStatus` | `200` with a [monitor page](#monitor-configuration). The search is literal, case-insensitive, and capped at 120 characters. `400` for invalid queries. |
| `GET /api/monitors/:id` | Monitor ID | `200` with monitor data. `400` for an invalid ID or `404` when the monitor is missing. |
| `PATCH /api/monitors/:id` | Monitor ID and a nonempty subset of configuration fields excluding `enabled` | `200` with the updated monitor. `400` for invalid input, `403` for an unapproved replacement URL, or `404` when missing. |
| `PATCH /api/monitors/:id/status` | Monitor ID and `{"enabled":false}` or `{"enabled":true}` | `200` with updated monitor data. `400` for invalid input, `403` if resume targets an unapproved URL, `404` when missing, or `409` on a concurrent configuration change during resume. |
| `DELETE /api/monitors/:id` | Monitor ID | `204` with an empty body. `400` for an invalid ID or `404` when missing. Stored observations and incidents remain accessible. |
| `POST /api/monitors/:id/check` | Monitor ID | `200` with `{"data":{"status":"checked"}}` once the worker records a check. `400` for an invalid ID, `403` if blocked by the URL policy, `404` when missing, `409` for paused, overlapping, or skipped work, `429` at capacity, or `503` when the worker cannot complete the check. |
| `GET /api/monitors/:id/checks` | Monitor ID, `page`, `limit`, `success`, `statusAfter` | `200` with a [health check page](#health-checks). `400` for invalid inputs or `404` if the ID has neither configuration nor retained checks. |
| `GET /api/monitors/:id/incidents` | Monitor ID, `page`, `limit`, `status` (`OPEN` or `RESOLVED`) | `200` with an [incident page](#incidents). `400` for invalid inputs or `404` if the ID has neither configuration nor retained checks. |
| `GET /api/monitors/:id/metrics` | Monitor ID and `range` | `200` with [per-monitor analytics](#analytics). `400` for invalid inputs or `404` if the ID has neither configuration nor retained checks. |
| `GET /api/incidents` | `page`, `limit`, `monitorId`, `status` (`OPEN` or `RESOLVED`) | `200` with an [incident page](#incidents), newest opening first. `400` for invalid filters. |
| `GET /api/incidents/:id` | Opening check ID | `200` with one [incident](#incidents). `400` for an invalid ID or `404` for an unknown opening. |

### Monitor configuration

For creation, `name` and `url` are required. Optional fields are `description`, `intervalSeconds`, `timeoutMs`, `failureThreshold`, and `enabled`. Defaults are 60 seconds, 5,000 ms, three failures, and enabled. The [database field table](ARCHITECTURE.md#monitor) lists the limits enforced by validation. URL approval uses the canonical absolute HTTP(S) URL from the backend allowlist.

```json
{"name":"Local demo","url":"http://127.0.0.1:4000/health","intervalSeconds":5,"timeoutMs":1500,"failureThreshold":3}
```

A detail response and successful create, edit, or status response wrap the monitor in `data`. For example, a paused monitor has no scheduled time.

```json
{
  "data": {
    "_id": "507f1f77bcf86cd799439011",
    "name": "Local demo",
    "url": "http://127.0.0.1:4000/health",
    "intervalSeconds": 5,
    "timeoutMs": 1500,
    "failureThreshold": 3,
    "enabled": false,
    "createdAt": "2026-12-16T04:00:00.000Z",
    "updatedAt": "2026-12-16T04:05:00.000Z"
  }
}
```

The list uses `{"data":[],"meta":{"page":1,"limit":20,"total":0,"totalPages":0}}` for an empty result. `includeStatus=true` adds `status`, `lastCheckedAt`, and `lastResponseTimeMs` for each row. Enabled monitors can also include `nextCheckAt`. A `checked` manual response confirms persistence even when the monitored endpoint returned an error. Retrieve the observed outcome through the checks endpoint.

### Health checks

The `statusAfter` filter accepts `PENDING`, `UP`, `DEGRADED`, and `DOWN`. Checks are ordered newest first. `meta.status` describes the monitor’s latest state before filtering. Old observations are normalized for display.

```json
{
  "data": [{
    "_id": "507f1f77bcf86cd799439012",
    "monitorId": "507f1f77bcf86cd799439011",
    "statusCode": 503,
    "success": false,
    "errorType": "http_status",
    "responseTimeMs": 22.5,
    "consecutiveFailures": 3,
    "statusAfter": "DOWN",
    "transition": "OPEN",
    "checkedAt": "2026-12-16T04:00:00.000Z"
  }],
  "meta": {"page":1,"limit":20,"total":1,"totalPages":1,"status":"DOWN"}
}
```

### Incidents

The incident ID is the opening observation ID. List endpoints wrap an array in `data` and include standard page metadata. Open incidents have null recovery fields and duration. When the configuration has been deleted, `monitorName` can be null.

```json
{
  "data": {
    "_id": "507f1f77bcf86cd799439012",
    "monitorId": "507f1f77bcf86cd799439011",
    "monitorName": "Local demo",
    "errorType": "http_status",
    "statusCode": 503,
    "status": "RESOLVED",
    "openedAt": "2026-12-16T04:00:00.000Z",
    "recoveredAt": "2026-12-16T04:00:10.000Z",
    "recoveryCheckId": "507f1f77bcf86cd799439013",
    "durationMs": 10000
  }
}
```

### Analytics

Both analytics endpoints return `{data: {...}}` with `range`, `reliability`, `series`, and `incidents`. The overview adds `monitors`. Per-monitor metrics add `status`, `lastCheckedAt`, and up to 48 recorded outcomes under `availability`.

```json
{
  "data": {
    "range": {"key":"24h","from":"2026-12-15T04:00:00.000Z","to":"2026-12-16T04:00:00.000Z"},
    "reliability": {"checks":0,"successfulChecks":0,"averageLatencyMs":null,"uptimePercent":null,"p95LatencyMs":null},
    "incidents": {"active":0,"opened":0,"resolved":0,"meanTimeToResolveMs":null},
    "monitors": {"total":0,"up":0,"degraded":0,"down":0,"pending":0,"paused":0},
    "series": [{"time":"2026-12-15T04:00:00.000Z","checks":0,"successfulChecks":0,"averageLatencyMs":null,"uptimePercent":null}]
  }
}
```

Only the first empty time bucket is shown in this example. Availability items include `_id`, `checkedAt`, and `success`. [Metric definitions](#metric-definitions)

### Errors

Invalid path IDs, bodies, and supported query filters return `400` with an error and validation details. Malformed API JSON returns `400 {"error":"Malformed JSON"}`. Oversized validated bodies return `413`. Unknown routes return `404 {"error":"Route not found"}`. Unexpected API errors return `500 {"error":"Internal server error"}`.

```json
{"error":"Invalid request","details":[{"field":"id","message":"Use a valid MongoDB ObjectId."}]}
```

## Standalone demo API

| Method and path | Inputs | Response and errors |
| --- | --- | --- |
| `GET /health` and `GET /health/01` through `/health/49` | A fixed health path | `200 {"status":"ok"}` when healthy, `503 {"status":"unavailable"}` in unavailable mode, or a delayed `200` after eight seconds in slow mode if the client is still connected. |
| `GET /mode` | None | `200 {"mode":"healthy"}` or the active mode. `404` when development controls are disabled. |
| `POST /mode` | JSON `{"mode":"unavailable"}`, `healthy`, or `slow` | `200` with the new mode, `400` for an invalid mode or malformed JSON, `403` for an unapproved browser origin, `404` when disabled, or `413` above the 1 KB JSON limit. Express body-parser errors use the demo's default error handler. |

Demo mode is shared by all health paths. The Vite development proxy exposes the mode actions to the dashboard at `/demo-control/mode`. [Demo walkthrough](DEMO_GUIDE.md)

## Metric definitions

Both analytics endpoints accept rolling 24-hour, 7-day, and 30-day windows. Buckets are aligned to UTC hours for 24 hours and UTC days for the other ranges.

- **Uptime** is successful checks divided by all recorded checks in the range. An empty range returns `null`.
- **Average latency and P95** use successful checks in the range. P95 is the exact nearest-rank value at position `ceil(0.95 × N)` in ascending latency order. A range with zero successful checks returns `null` for both metrics. [MongoDB window document numbering](https://www.mongodb.com/docs/manual/reference/mql/window-functions/documentnumber/)
- **Incidents** report openings and recoveries by their event times within the range. Active incidents reflect current unresolved history. Mean time to resolve averages durations for incidents recovered within the range and returns `null` when none qualify.
- **Monitor counts** reflect the current inventory. Paused monitors are counted separately from enabled monitor states. Global reliability and incidents include retained observations from deleted monitors.

## PowerShell example

Start the API with the exact local demo URL in its allowlist. Run these requests against your local instance.

```powershell
$monitors = 'http://127.0.0.1:3000/api/monitors'
$configuration = @{
  name = 'Local demo API'
  url = 'http://127.0.0.1:4000/health'
} | ConvertTo-Json
$created = Invoke-RestMethod -Method Post -Uri $monitors -ContentType 'application/json' -Body $configuration
$detail = "$monitors/$($created.data._id)"

Invoke-RestMethod -Uri "${monitors}?page=1&limit=10&enabled=true"
Invoke-RestMethod -Uri $detail
Invoke-RestMethod -Method Patch -Uri $detail -ContentType 'application/json' -Body '{"timeoutMs":2500}'
Invoke-RestMethod -Method Patch -Uri "$detail/status" -ContentType 'application/json' -Body '{"enabled":false}'
Invoke-RestMethod -Method Patch -Uri "$detail/status" -ContentType 'application/json' -Body '{"enabled":true}'
Invoke-RestMethod -Method Delete -Uri $detail
```

The first response includes the generated ID, timestamps, and the default 60-second interval, 5,000 ms timeout, failure threshold of three, and enabled state. The update returns `timeoutMs: 2500`. The status requests return `enabled: false` and then `enabled: true`. The delete has no response body. A subsequent GET for the same ID returns HTTP 404.
