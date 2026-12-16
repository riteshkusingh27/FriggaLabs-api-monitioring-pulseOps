# Milestone 6 review

## Monitoring workflow

1. **Registration.** The monitor controller validates the request with Zod. The monitor service verifies the canonical URL against the configured allowlist and stores a Mongoose monitor with its configuration and next check time.
2. **Execution.** Express starts one worker. The scheduler finds due, enabled monitors. It shares concurrency slots and per-monitor locks with manual checks. Each request goes through the same URL policy, public DNS address validation, timeout, and manual redirect handling.
3. **Persistence.** The worker reads the prior persisted state, evaluates the new observation, and records it in MongoDB. Opening and recovery events share an incident ID. Retries reuse the observation ID, and a conditional update advances scheduling for the same eligible configuration.
4. **Presentation.** Express derives incidents and reliability metrics from MongoDB. The frontend polls active TanStack Query views every five seconds and invalidates affected queries after monitor mutations. Recharts renders the returned time buckets. [Architecture](ARCHITECTURE.md)

## Prioritized findings and corrections

| Priority | Finding and root cause | Correction and regression check |
| --- | --- | --- |
| High | Express had no browser origin policy. Approved cross-origin dashboards received an ordinary Express OPTIONS response, and the API never checked browser origins before dispatching requests. | Mount exact-origin validation and supported CORS preflights before API routes. Keep local demo mode changes restricted to local browser origins. The approved preflight regression initially returned HTTP 200 instead of HTTP 204. [Express app](../server/src/app.js) · [Origin middleware](../server/src/middleware/browser-origins.js) · [Demo mode handler](../demo-api/src/app.js) |
| Medium | The incident integration fixture used port 4000, which is occupied whenever the development demo is running. | Let the fixture select an ephemeral port and map authorized demo URLs to it at the test-only fetch boundary. The unchanged fixture reproduced `EADDRINUSE` alongside the live demo. [Incident integration test](../server/test/incidents.integration.test.js) |
| Medium | The chart enabled dots only when the entire series contained one observation. With multiple observations separated by missing buckets, isolated samples produced neither visible line segments nor dots. | Draw dots for recorded values while keeping lines disconnected across missing buckets. Verify with an isolated history containing separated samples. [HistoryChart](../client/src/components/charts.jsx) |

## Security coverage and operating limits

- Exact endpoint matching happens at monitor registration, configuration changes, resume, and request time. Public DNS replies are checked before their addresses reach the connector. The fixed demo paths are the explicit loopback exception. Native HTTP tests verify status recording, timeout handling, and redirect handling. [URL policy](../server/src/monitor-url.js) · [Probe](../server/src/workers/monitor-probe.js) · [DNS lookup](../server/src/workers/public-lookup.js) · [OWASP SSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
- Route IDs, inputs, pagination, and filters are validated before they reach MongoDB. Search uses escaped literal input. Invalid environment settings report variable names. Local environment files are ignored by Git. Monitor URLs are visible as metadata in the API and dashboard, so use endpoints without secrets in their URL. [Monitor validation](../server/src/validators/monitor.js) · [Query validation](../server/src/validators/query.js) · [Configuration](../server/src/config.js)
- The API binds to loopback and assumes trusted local users. Browser-origin validation is a browser boundary. The scheduler coordinates one backend process. Observation history is retained, and analytics operate on stored checks within the requested range. Measurements still awaiting their first successful MongoDB write can be lost when the process exits. [Browser CORS behavior](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) · [Monitoring engine](monitoring-engine.md)

## Verification commands

Run these in PowerShell from the repository root with Docker MongoDB running. The integration tests use temporary databases and dynamically allocated HTTP ports.

```powershell
docker compose up -d mongodb
$env:PULSEOPS_TEST_MONGODB_URI = 'mongodb://127.0.0.1:27017'
npm.cmd exec --workspace server -- vitest run --testTimeout=15000 --maxWorkers=2
Remove-Item Env:PULSEOPS_TEST_MONGODB_URI
npm.cmd run build
```

For manual dashboard verification, use the [startup and demo workflow](../README.md#run-locally). Code0 evidence remains pending. [AI development log](AI_USAGE.md)

The baseline run passed 71 tests with two MongoDB tests skipped. With MongoDB enabled after the fixes, all 83 tests passed across 11 files while the live demo remained running. The production client build passed, and its assets omitted the demo control client.

Headless Chrome exercised all five pages against isolated Express, MongoDB, and demo instances. The run verified automatic dashboard polling, loading and error states with a successful retry, empty history, validation and monitor mutations, exact P95 display, sparse chart points, a real demo outage and recovery, and a 390 px viewport. Deletion retained incident history. Earlier browser harness attempts timed out during navigation or failed while intercepting a request. The completed run used controlled backend responses for its loading and error checks.
