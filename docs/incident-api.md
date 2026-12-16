# Incident detection and history

## State transitions

| Previous state and check result | New state | Incident event |
| --- | --- | --- |
| No observations yet | `PENDING` | None |
| Successful check from `PENDING`, `UP`, or `DEGRADED` | `UP`, reset the failure streak | None |
| Failure below the configured threshold | `DEGRADED`, increment the streak | None |
| Failure reaches the threshold | `DOWN`, increment the streak | `OPEN` |
| Another failure while `DOWN` | `DOWN`, increment the streak | None |
| Successful check while `DOWN` | `UP`, reset the streak | `RECOVER` |

The worker reads the previous persisted check before applying the transition. An OPEN check's `_id` is the incident ID. The RECOVER check stores that ID in `incidentId`, and a unique sparse index permits one recovery per opening. Opening or recovering an incident takes one health-check insert. The API joins those records, with duration measured in milliseconds from the confirmed OPEN check through the RECOVER check. An open incident has `durationMs: null`.

## Consistency policies

- Pausing stops new probes and keeps the last health state, failure streak, and open incident. A probe already started can still contribute its result. Incident duration includes time spent paused or stopped.
- Configuration changes apply to new checks. Checks already in flight use their original configuration. Edits keep the monitor's identity and history, including when the URL changes. A threshold change takes effect on the next check, and a monitor already down recovers on a successful check.
- Scheduled and manual checks share the same per-monitor lock in the single worker process. A database failure leaves the measurement pending for retry with the same check ID. The worker restores its state from MongoDB after a restart, and database failures never contribute to the service failure streak. Observations that remained in memory before their first successful write can be lost when the process exits.
- Older Phase 3 observations remain in MongoDB. The API displays legacy successes as `UP` and failures as `DEGRADED`. The worker continues the persisted streak from the latest legacy check. A subsequent failure can open an incident, and incident timestamps begin with that new observation.
- Per-monitor timestamps remain in observation order if the system clock moves backward. The worker advances a non-increasing recorded timestamp by one millisecond past the previous check.
- Deleting a monitor preserves its health checks and incidents. The history endpoints continue to accept the original ID when it has retained observations.

## Read endpoints

| Endpoint | Filters | Response |
| --- | --- | --- |
| `GET /api/incidents` | Optional `monitorId` and `status=OPEN\|RESOLVED` | Paginated incidents, newest openings first |
| `GET /api/incidents/:id` | OPEN check's ObjectId | One incident under `data` |
| `GET /api/monitors/:id/incidents` | Optional `status=OPEN\|RESOLVED` | Paginated incidents for the monitor |
| `GET /api/monitors/:id/checks` | Optional `success=true\|false` and `statusAfter=PENDING\|UP\|DEGRADED\|DOWN` | Paginated checks and the latest health state in `meta.status` |

List responses use `{ "data": [], "meta": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 } }`. Set `page` and `limit` to navigate results. The maximum page size is 100. The latest health state is independent of the checks filter, so a monitor with zero observations reports `PENDING`. Monitor management responses continue to expose the pause setting as `enabled`. Invalid IDs and filters return HTTP 400. An unknown incident or a monitor ID with neither a configuration nor retained checks returns HTTP 404.

```powershell
$api = 'http://127.0.0.1:3000/api'
Invoke-RestMethod "${api}/incidents?status=OPEN&page=1&limit=10"
Invoke-RestMethod "${api}/incidents/<opening-check-id>"
Invoke-RestMethod "${api}/monitors/<monitor-id>/incidents?status=RESOLVED"
Invoke-RestMethod "${api}/monitors/<monitor-id>/checks?success=false&limit=5"
```

## Verify

Run `npm.cmd test` for the standard suite. To run the MongoDB integration test, start Docker MongoDB and leave port 4000 available for the test's demo server.

```powershell
$env:PULSEOPS_TEST_MONGODB_URI = 'mongodb://127.0.0.1:27017'
npm.cmd exec --workspace server -- vitest run --testTimeout=15000 --maxWorkers=2
Remove-Item Env:PULSEOPS_TEST_MONGODB_URI
```

The integration test uses and cleans up a temporary database. It switches the actual demo endpoint to HTTP 503 and back, checks duration and stable IDs, restarts the worker against the same MongoDB history, and exercises the read endpoints and retention policy.

To reproduce by hand, follow the demo setup and create a monitor with `failureThreshold: 2`. While the demo is unavailable, observe one `DEGRADED` check followed by one OPEN incident. Keep it unavailable for further checks, then restart the backend. Switch the demo to healthy and request the same incident ID. Its status becomes `RESOLVED` and the duration is populated. A live backend restart check verified one persisted OPEN and one persisted RECOVER with the same incident ID against Docker MongoDB. [Demo setup](monitoring-engine.md)
