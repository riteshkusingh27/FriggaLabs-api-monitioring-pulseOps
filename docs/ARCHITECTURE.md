# PulseOps architecture

PulseOps is a MERN application organized as an npm workspace. Express and its monitoring worker share one Node.js process. MongoDB runs in Docker for local development. The React dashboard and the optional Express demo run separately.

| Component | Responsibilities |
| --- | --- |
| Dashboard | React Router renders Overview, Monitors, Monitor Details, Incidents, and the development Demo Playground. TanStack Query fetches, caches, and refreshes active queries every five seconds. Mutations invalidate related queries. Recharts draws server-provided metrics. |
| Express API | Routes dispatch to controllers, Zod validates requests, and services implement monitor management and history queries. Shared middleware handles browser origins and formats API errors. The API binds to loopback. |
| Worker | An interval-driven scheduler selects due, enabled monitors, accepts manual requests, and executes asynchronous GET probes through Undici. Job slots and a monitor-ID map enforce concurrency and prevent overlap within the process. |
| MongoDB | Mongoose stores monitor configuration and health checks. API services derive incident history and reliability metrics from those records. |
| Demo service | The loopback Express app serves 50 health paths. Its development controls switch their shared mode. Vite proxies the dashboard controls to the demo. |

[Architecture diagrams](#architecture-diagrams)

## Registration through display

1. The API validates and canonicalizes the submitted URL, then verifies exact approval before creating a monitor. A newly enabled monitor is due immediately. HTTP URL approval includes its canonical scheme, host, port, path, and query.
2. The worker reserves a slot and reads the monitor plus its latest persisted observation. A manual check enters the same scheduling lock. It rechecks URL approval before the request. Public DNS results are checked at connection time, automatic redirects are disabled, and an abort signal bounds the probe.
3. The worker measures latency through response headers, classifies the result, evaluates the status transition, and writes one health check. A conditional update schedules the next check using the completed observation and monitor interval. This update respects pauses, deletion, and configuration changes made during the probe.
4. The next dashboard poll reads updated status, incidents, and metrics from the API. Incident history is derived from opening and recovery checks. The analytics service aggregates successful and failed observations in MongoDB and returns time buckets for charts.

## Errors and process lifecycle

- Express starts after the initial MongoDB connection. Its health route reports database connection readiness. Shutdown cancels outstanding probes, waits for active persistence jobs, and disconnects after closing the HTTP server and worker.
- A probe failure can contribute to the service failure streak. A database failure leaves the job pending for retry and preserves the observation ID. A blocked destination advances scheduling without recording a failed target check.
- API validation returns field-level details. Unknown resources and invalid state changes use structured errors. The browser shows loading, empty, and retry states using the same query client.

[API reference](API_REFERENCE.md) · [Database design](#database-design) · [Worker details](#worker-execution-and-persistence)

## Architecture diagrams

### Overall architecture

```mermaid
flowchart LR
    UI["React dashboard"] -->|"REST via Vite proxy in development"| API["Express API"]
    UI -->|"Development mode controls"| Demo["Local demo API"]
    API -->|"Starts worker and submits manual checks"| Worker["Background worker"]
    API -->|"CRUD, history, analytics"| Mongo[("MongoDB")]
    Worker -->|"GET with deadline"| Target["Approved public endpoints"]
    Worker -->|"GET with deadline"| Demo
    Worker -->|"Reads state and writes checks"| Mongo
```

### Registration and check lifecycle

```mermaid
sequenceDiagram
    participant UI as API client
    participant API as Express
    participant DB as MongoDB
    participant W as Worker
    participant Target as Approved endpoint
    UI->>API: POST /api/monitors
    API->>API: Validate configuration and exact URL approval
    API->>DB: Insert monitor with its initial schedule
    API-->>UI: 201 and monitor ID
    W->>DB: Poll for due enabled monitors
    opt Manual check
        UI->>API: POST /api/monitors/:id/check
        API->>W: Submit to the same worker
    end
    W->>W: Acquire a concurrency slot and monitor lock
    W->>DB: Read current configuration and latest observation
    W->>W: Recheck approved destination
    W->>Target: HTTP GET with timeout and manual redirects
    Target-->>W: Response or request failure
    W->>W: Measure latency and evaluate state transition
    W->>DB: Insert observation and any incident event
    W->>DB: Conditionally advance nextCheckAt
    W->>W: Release slot and lock
    UI->>API: Poll history and analytics
    API-->>UI: Current state and metrics
```

### Incident detection and recovery

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> UP: Success, reset streak
    PENDING --> DEGRADED: Failure below threshold
    PENDING --> DOWN: Threshold one, OPEN
    UP --> UP: Success, reset streak
    UP --> DEGRADED: Failure below threshold
    UP --> DOWN: Threshold reached, OPEN
    DEGRADED --> DEGRADED: Failure below threshold
    DEGRADED --> DOWN: Threshold reached, OPEN
    DEGRADED --> UP: Success, reset streak
    DOWN --> DOWN: Further failure
    DOWN --> UP: Success, RECOVER and reset streak
```

Pause is a monitor configuration setting. It preserves the last observed health state and the current incident.

### MongoDB data relationships

```mermaid
flowchart LR
    Monitor["Monitor document with _id"] -->|"Referenced by monitorId"| Check["Many HealthCheck documents"]
    Check -.->|"An OPEN observation represents an incident"| Opening["OPEN HealthCheck with _id"]
    Recovery["Zero or one RECOVER HealthCheck"] -->|"incidentId references OPEN _id"| Opening
    Opening -->|"Pair at read time"| Incident["Incident API response"]
    Recovery -->|"Optional resolution timestamp"| Incident
```


## Database design

PulseOps uses the `monitors` and `healthchecks` MongoDB collections through Mongoose. The incident API derives its rows from health check events. [Data relationship diagram](#mongodb-data-relationships)

### Monitor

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

### HealthCheck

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

### Indexes and query paths

| Collection | Index | Purpose |
| --- | --- | --- |
| Both | `_id` unique | Identity and direct lookup |
| `monitors` | `{ enabled: 1, nextCheckAt: 1, _id: 1 }` | Pick enabled, due monitors in schedule order |
| `healthchecks` | `{ monitorId: 1, checkedAt: -1, _id: -1 }` | Look up the latest check and sort paginated monitor history |
| `healthchecks` | `{ checkedAt: -1 }` | Bound cross-monitor analytics by check time |
| `healthchecks` | `{ incidentId: 1 }`, sparse unique | Look up the recovery and allow at most one recovery per opening |
| `healthchecks` | `{ checkedAt: -1, _id: -1 }`, partial for `OPEN` | Order incident openings by time |

### Consistency and retention

The worker uses the latest observation to reconstruct state across restarts and persists an incident transition with that observation. An `OPEN` check supplies the incident ID. The corresponding `RECOVER` check stores that ID. Incident detail and MTTR use their timestamps.

The observation insert and schedule update are separate writes. An in-memory retry preserves the observation ID. After a restart, a persisted observation allows the worker to repair a schedule that did not advance. The next-check update is conditional on the monitor still matching the configuration snapshot used for the check. Deleting a monitor retains its observations and incident history. [Monitor schema](../server/src/models/monitor.js) · [Health check schema](../server/src/models/health-check.js)

## Worker execution and persistence

The Express process starts one worker after connecting to MongoDB. The worker polls enabled monitors that have a due or missing `nextCheckAt`. Each job reserves a concurrency slot and locks its monitor ID until it finishes. The internal `checkNow(id)` method uses the same slots and lock, skips paused or missing monitors, and reports when a monitor is already in progress or capacity is full. Use one backend process per database for this phase because the lock lives in that process.

Each probe uses native Fetch with HTTP GET. The configured `timeoutMs` covers connection setup and response headers. Latency is measured with `performance.now()` through receipt of the headers or request failure. The response body is discarded. Results distinguish HTTP status failures, DNS errors, timeouts, and other network errors. The worker rechecks the exact URL allowlist, validates public DNS replies through Undici's connection dispatcher, and disables automatic redirects. The local exception covers only explicitly approved demo health paths on port 4000. [Undici dispatcher documentation](https://github.com/nodejs/undici/blob/main/docs/docs/api/Fetch.md)

The worker stores actual measurements, consecutive failures, and incident transitions in `HealthCheck`. It schedules the next check from the completion time plus the configured interval. Its conditional update applies only while the monitor is still enabled and the schedule and checked configuration match. A probe already in flight can finish after a pause or deletion, and any saved observation remains part of the retained history. [State transitions and incident history](API_REFERENCE.md#incidents)

Database errors are logged separately from endpoint failures. A completed probe occupies its existing slot while a failed history write or schedule update is retried. Retries reuse the same observation ID. If the process exits after saving history but before advancing the schedule, the next worker can recover the schedule from the latest observation. Results awaiting their first successful write are held in memory. On shutdown the worker stops polling, cancels outstanding requests, and waits for active persistence calls before disconnecting.

### Consistency policies

- Pausing stops new probes and keeps the last health state, failure streak, and open incident. A probe already started can still contribute its result. Incident duration includes time spent paused or stopped.
- Configuration changes apply to new checks. Checks already in flight use their original configuration. Edits keep the monitor's identity and history, including when the URL changes. A threshold change takes effect on the next check, and a monitor already down recovers on a successful check.
- Scheduled and manual checks share the same per-monitor lock in the single worker process. A database failure leaves the measurement pending for retry with the same check ID. The worker restores its state from MongoDB after a restart, and database failures never contribute to the service failure streak. Observations that remained in memory before their first successful write can be lost when the process exits.
- Older Phase 3 observations remain in MongoDB. The API displays legacy successes as `UP` and failures as `DEGRADED`. The worker continues the persisted streak from the latest legacy check. A subsequent failure can open an incident, and incident timestamps begin with that new observation.
- Per-monitor timestamps remain in observation order if the system clock moves backward. The worker advances a non-increasing recorded timestamp by one millisecond past the previous check.
- Deleting a monitor preserves its health checks and incidents. The history endpoints continue to accept the original ID when it has retained observations.

## Engineering design decisions

The alternatives below describe the trade-offs relevant to the implementation.

| Decision | Reason and trade-off | Alternative |
| --- | --- | --- |
| Express and the worker share a process | A single application startup and shared concurrency controls keep local operation simple. Worker locks are process-local. | A queue-backed worker pool would require shared leases, durable jobs, and separate deployment. |
| Persist schedules and derive health from checks | MongoDB stores due times and observations, so a restart can recover monitor state and repair an interrupted schedule. An in-memory retry can lose an observation whose insert never completed. | A durable job journal would provide a recoverable pending queue at the cost of additional writes and lifecycle rules. |
| Store incidents as health check transitions | Opening or resolving an outage takes one observation insert. The original opening ID remains stable. History reads pair events and perform more work than reading a materialized incident record. | A separate incident collection would speed some reads and require coordination of observation and incident writes. |
| Serialize probes per monitor and bound total work | The same lock handles manual and scheduled requests and preserves check ordering for each monitor. A manual request can return 409 or 429 when work is already in progress or capacity is full. | An admission queue could delay excess work and would need a policy for stale jobs and queue growth. |
| Allow exact canonical URLs and validate public DNS at connection time | The explicit scope is easy to review and also applies to manual probes. Every target requires an allowlist entry. | A domain-wide policy requires a broader trust decision for each hostname and its paths. |
| Poll active dashboard queries | Five-second polling and post-mutation invalidation work through ordinary HTTP and the local development proxy. Freshness depends on the poll and probe intervals. | A push channel would add connection management and delivery semantics. |
| Calculate reliability in MongoDB | The API uses stored checks for uptime, latency, percentile, and incident timing. Exact P95 requires ordering successful checks in the requested range. | Materialized buckets or approximate percentiles would change the storage and accuracy trade-offs. |
