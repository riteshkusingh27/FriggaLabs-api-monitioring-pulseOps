# PulseOps architecture

PulseOps is a MERN application organized as an npm workspace. Express and its monitoring worker share one Node.js process. MongoDB runs in Docker for local development. The React dashboard and the optional Express demo run separately.

| Component | Responsibilities |
| --- | --- |
| Dashboard | React Router renders Overview, Monitors, Monitor Details, Incidents, and the development Demo Playground. TanStack Query fetches, caches, and refreshes active queries every five seconds. Mutations invalidate related queries. Recharts draws server-provided metrics. |
| Express API | Routes dispatch to controllers, Zod validates requests, and services implement monitor management and history queries. Shared middleware handles browser origins and formats API errors. The API binds to loopback. |
| Worker | An interval-driven scheduler selects due, enabled monitors, accepts manual requests, and executes asynchronous GET probes through Undici. Job slots and a monitor-ID map enforce concurrency and prevent overlap within the process. |
| MongoDB | Mongoose stores monitor configuration and health checks. API services derive incident history and reliability metrics from those records. |
| Demo service | The loopback Express app serves 50 health paths. Its development controls switch their shared mode. Vite proxies the dashboard controls to the demo. |

[Architecture, lifecycle, state, and data diagrams](diagrams/README.md)

## Registration through display

1. The API validates and canonicalizes the submitted URL, then verifies exact approval before creating a monitor. A newly enabled monitor is due immediately. HTTP URL approval includes its canonical scheme, host, port, path, and query.
2. The worker reserves a slot and reads the monitor plus its latest persisted observation. A manual check enters the same scheduling lock. It rechecks URL approval before the request. Public DNS results are checked at connection time, automatic redirects are disabled, and an abort signal bounds the probe.
3. The worker measures latency through response headers, classifies the result, evaluates the status transition, and writes one health check. A conditional update schedules the next check using the completed observation and monitor interval. This update respects pauses, deletion, and configuration changes made during the probe.
4. The next dashboard poll reads updated status, incidents, and metrics from the API. Incident history is derived from opening and recovery checks. The analytics service aggregates successful and failed observations in MongoDB and returns time buckets for charts.

## Errors and process lifecycle

- Express starts after the initial MongoDB connection. Its health route reports database connection readiness. Shutdown cancels outstanding probes, waits for active persistence jobs, and disconnects after closing the HTTP server and worker.
- A probe failure can contribute to the service failure streak. A database failure leaves the job pending for retry and preserves the observation ID. A blocked destination advances scheduling without recording a failed target check.
- API validation returns field-level details. Unknown resources and invalid state changes use structured errors. The browser shows loading, empty, and retry states using the same query client.

[API reference](API_REFERENCE.md) · [Database design](DATABASE_DESIGN.md) · [Worker details](monitoring-engine.md)
