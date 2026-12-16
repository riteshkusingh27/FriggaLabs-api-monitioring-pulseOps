# Architecture diagrams

## Overall architecture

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

## Registration and check lifecycle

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

## Incident detection and recovery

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

## MongoDB data relationships

```mermaid
flowchart LR
    Monitor["Monitor document with _id"] -->|"Referenced by monitorId"| Check["Many HealthCheck documents"]
    Check -.->|"An OPEN observation represents an incident"| Opening["OPEN HealthCheck with _id"]
    Recovery["Zero or one RECOVER HealthCheck"] -->|"incidentId references OPEN _id"| Opening
    Opening -->|"Pair at read time"| Incident["Incident API response"]
    Recovery -->|"Optional resolution timestamp"| Incident
```

[Architecture explanation](../ARCHITECTURE.md) · [Fields and indexes](../DATABASE_DESIGN.md)
