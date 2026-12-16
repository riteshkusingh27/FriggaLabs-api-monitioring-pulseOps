# Monitoring engine

The Express process starts one worker after connecting to MongoDB. The worker polls enabled monitors that have a due or missing `nextCheckAt`. Each job reserves a concurrency slot and locks its monitor ID until it finishes. The internal `checkNow(id)` method uses the same slots and lock, skips paused or missing monitors, and reports when a monitor is already in progress or capacity is full. Use one backend process per database for this phase because the lock lives in that process.

Each probe uses native Fetch with HTTP GET. The configured `timeoutMs` covers connection setup and response headers. Latency is measured with `performance.now()` through receipt of the headers or request failure. The response body is discarded. Results distinguish HTTP status failures, DNS errors, timeouts, and other network errors. The worker rechecks the exact URL allowlist, validates public DNS replies through Undici's connection dispatcher, and disables automatic redirects. The local exception covers only explicitly approved demo health paths on port 4000. [Undici dispatcher documentation](https://github.com/nodejs/undici/blob/main/docs/docs/api/Fetch.md)

The worker stores actual measurements, consecutive failures, and incident transitions in `HealthCheck`. It schedules the next check from the completion time plus the configured interval. Its conditional update applies only while the monitor is still enabled and the schedule and checked configuration match. A probe already in flight can finish after a pause or deletion, and any saved observation remains part of the retained history. [State transitions and incident history](incident-api.md)

Database errors are logged separately from endpoint failures. A completed probe occupies its existing slot while a failed history write or schedule update is retried. Retries reuse the same observation ID. If the process exits after saving history but before advancing the schedule, the next worker can recover the schedule from the latest observation. Results awaiting their first successful write are held in memory. On shutdown the worker stops polling, cancels outstanding requests, and waits for active persistence calls before disconnecting.

## Verify locally

Run `npm.cmd ci` and `docker compose up -d`. Confirm MongoDB responds with `docker compose exec -T mongodb mongosh --quiet --eval 'db.adminCommand({ping:1})'`. In `server/.env`, include the exact demo endpoint in the existing approved URL array.

```dotenv
MONITOR_ALLOWED_URLS='["http://127.0.0.1:4000/health"]'
MONITOR_CONCURRENCY=5
MONITOR_POLL_MS=1000
```

Start `npm.cmd run dev:demo` and `npm.cmd run dev:server` in separate terminals. The client can stay closed. Create a monitor and switch the demo mode after a result appears in MongoDB.

```powershell
$api = 'http://127.0.0.1:3000/api/monitors'
$demo = 'http://127.0.0.1:4000/mode'
$configuration = @'
{"name":"Local demo","url":"http://127.0.0.1:4000/health","intervalSeconds":2,"timeoutMs":750}
'@
$monitor = (Invoke-RestMethod -Method Post -Uri $api -ContentType 'application/json' -Body $configuration).data
$monitor._id
Invoke-RestMethod -Method Post -Uri $demo -ContentType 'application/json' -Body '{"mode":"unavailable"}'
# After the 503 is recorded, switch to slow for the timeout case.
Invoke-RestMethod -Method Post -Uri $demo -ContentType 'application/json' -Body '{"mode":"slow"}'
# After a timeout is recorded, restore the healthy mode.
Invoke-RestMethod -Method Post -Uri $demo -ContentType 'application/json' -Body '{"mode":"healthy"}'
```

Open `docker compose exec mongodb mongosh pulseops`. Substitute the ID printed above.

```javascript
db.healthchecks.find({ monitorId: ObjectId("<monitor-id>") })
  .sort({ checkedAt: -1 }).limit(10)
```

Expect a successful 200, an HTTP failure with status 503, a timeout with a null HTTP status, and a successful 200 after recovery. Each row includes the measured latency and timestamp. Pause the monitor with the status endpoint and confirm the history count stabilizes once any in-flight probe finishes. Run `npm.cmd test` to exercise the scheduler, probe classification, concurrency, retries, shutdown, and demo mode switching.

Phase 3 verification passed all 51 automated tests. A separate run against Docker MongoDB and the standalone demo recorded HTTP 200, HTTP 503, a timeout, and HTTP 200 after recovery. It also verified pause, resume, and deletion.
