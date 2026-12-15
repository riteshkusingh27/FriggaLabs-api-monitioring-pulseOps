# Code0 usage

| Activity | Evidence |
| --- | --- |
| MongoDB startup, outage, and recovery review | Awaiting Code0 output |
| Monitor schema and MongoDB index review | Pending |
| Monitoring worker and incident lifecycle review | Pending |
| Demo debugging or test review | Pending |

## Phase 1 review prompt

> Review PulseOps Phase 1’s MongoDB connection and startup design. Express starts after Mongoose connects, GET /api/health uses Mongoose connection state, and shutdown closes HTTP before disconnecting. Identify likely failure modes and suggest specific checks for initial connection failure, database outages, and recovery.
