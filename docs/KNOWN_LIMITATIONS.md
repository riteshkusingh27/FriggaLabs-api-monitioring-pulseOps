# Known limitations

- **Local evaluation.** Express, MongoDB, and the demo bind to loopback in the supplied configuration. API operations assume trusted local users. Browser-origin validation controls browser access, and an external deployment would need an authentication and authorization boundary.
- **One worker process per database.** The scheduler and manual checks share process-local locks. Distributed execution would need cross-process coordination.
- **Pending observations.** Measurements awaiting a first successful database write are held in memory. A process exit can lose these measurements. Committed history survives and supplies restart state.
- **Check-based uptime.** Uptime describes recorded probes. It approximates service availability between the scheduled observations. Latency and P95 only use successful checks.
- **History growth.** Checks and incidents are retained after monitor deletion. The implementation has no retention job. Long-lived deployments need a retention and analytics sizing policy.
- **Local demo scope.** The standalone demo shares one response mode across all 50 health paths. Dashboard mode controls are a development feature.
- **Test scope.** The suite covers controlled HTTP endpoints and isolated MongoDB databases. The project has no published production load or availability benchmark.

[Milestone 6 review](milestone-6-review.md) · [Test evidence](TEST_RESULTS.md)
