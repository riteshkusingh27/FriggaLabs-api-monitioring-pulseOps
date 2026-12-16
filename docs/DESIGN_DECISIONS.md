# Engineering design decisions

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

[Architecture](ARCHITECTURE.md) · [Known limitations](KNOWN_LIMITATIONS.md)
