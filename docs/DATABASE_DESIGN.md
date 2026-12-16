# Database design

PulseOps uses the `monitors` and `healthchecks` MongoDB collections through Mongoose. The incident API derives its rows from health check events. [Data relationship diagram](diagrams/README.md#mongodb-data-relationships)

## Monitor

| Field | Type | Default | Validation and meaning |
| --- | --- | --- | --- |
| `_id` | ObjectId | Generated | Monitor identity |
| `name` | String | Required | Trimmed, up to 120 characters |
| `url` | String | Required | Trimmed, up to 2,048 characters. Absolute HTTP or HTTPS. Credentials and fragments are rejected. Exact approval is enforced by the service. |
| `description` | String | Optional | Trimmed, up to 1,000 characters |
| `intervalSeconds` | Number | `60` | Safe integer from 1 to 2,147,483 |
| `timeoutMs` | Number | `5000` | Safe integer from 1 to 2,147,483,647 |
| `failureThreshold` | Number | `3` | Positive safe integer |
| `enabled` | Boolean | `true` | Controls eligibility for checks |
| `nextCheckAt` | Date | Current time for an enabled monitor | Pause removes it, and resume makes the monitor due immediately |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps | Worker schedule updates leave the configuration timestamp intact |
| `__v` | Number | Mongoose-managed version key | Excluded from monitor API responses |

## HealthCheck

| Field | Type | Default | Validation and meaning |
| --- | --- | --- | --- |
| `_id` | ObjectId | Generated | The worker assigns an ID before its first write and reuses it on retry |
| `monitorId` | ObjectId | Required | Reference to the observed monitor |
| `statusCode` | Number or null | `null` | Integer from 100 to 599 when an HTTP response exists |
| `responseTimeMs` | Number | Required | Finite, nonnegative measured latency |
| `success` | Boolean | Required | Successful HTTP check |
| `errorType` | String or null | `null` | `http_status`, `timeout`, `dns`, or `network` for failed checks |
| `consecutiveFailures` | Number | Required | Nonnegative safe integer. A success resets it to zero. |
| `statusAfter` | String | Required | `PENDING`, `UP`, `DEGRADED`, or `DOWN`. New observations record `UP`, `DEGRADED`, or `DOWN`. A monitor with no observations reads as `PENDING`. |
| `transition` | String | `NONE` | `NONE`, `OPEN`, or `RECOVER` |
| `incidentId` | ObjectId | Optional | Required only on a `RECOVER` observation and references the opening check |
| `checkedAt` | Date | Current time | Observation timestamp. The worker preserves per-monitor ordering if the system clock stalls or moves backward. |

The schema checks cross-field consistency. A successful check requires 2xx, a zero failure streak, and `UP`. Failed observations require an error classification and positive streak. An HTTP failure carries a non-2xx code. A timeout, DNS error, or network failure has a null code. An opening check records `DOWN`. A recovery requires the ID of a different opening check.

## Indexes and query paths

| Collection | Index | Purpose |
| --- | --- | --- |
| Both | `_id` unique | Identity and direct lookup |
| `monitors` | `{ enabled: 1, nextCheckAt: 1, _id: 1 }` | Pick enabled, due monitors in schedule order |
| `healthchecks` | `{ monitorId: 1, checkedAt: -1, _id: -1 }` | Look up the latest check and sort paginated monitor history |
| `healthchecks` | `{ checkedAt: -1 }` | Bound cross-monitor analytics by check time |
| `healthchecks` | `{ incidentId: 1 }`, sparse unique | Look up the recovery and allow at most one recovery per opening |
| `healthchecks` | `{ checkedAt: -1, _id: -1 }`, partial for `OPEN` | Order incident openings by time |

## Consistency and retention

The worker uses the latest observation to reconstruct state across restarts and persists an incident transition with that observation. An `OPEN` check supplies the incident ID. The corresponding `RECOVER` check stores that ID. Incident detail and MTTR use their timestamps.

The observation insert and schedule update are separate writes. An in-memory retry preserves the observation ID. After a restart, a persisted observation allows the worker to repair a schedule that did not advance. The next-check update is conditional on the monitor still matching the configuration snapshot used for the check. Deleting a monitor retains its observations and incident history. [Monitor schema](../server/src/models/monitor.js) · [Health check schema](../server/src/models/health-check.js)
