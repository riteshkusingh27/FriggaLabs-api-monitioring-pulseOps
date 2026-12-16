# Architecture

PulseOps uses a modular monolith. The React frontend will consume REST endpoints from the Express server. The monitoring worker will run inside the server process and persist monitor, check, and incident data to MongoDB.

## Phase 1 files

| File | Purpose |
| --- | --- |
| `package.json`, `package-lock.json` | Define the npm workspaces, shared commands, and reproducible dependency installation. |
| `compose.yaml` | Provide a local MongoDB instance with a readiness check and a persistent data volume. The container port is published on the loopback interface. |
| `.gitignore`, `server/.env.example` | Keep local settings and build outputs out of source control and provide example connection settings. |
| `server/src/config.js` | Validate the port and MongoDB connection string without logging the connection string. |
| `server/src/db.js` | Manage Mongoose connections and expose connection readiness. |
| `server/src/app.js` | Assemble the Express app with its health endpoint, JSON 404 response, and centralized error handler. |
| `server/src/index.js` | Connect to MongoDB before listening, report startup failures, and close HTTP and database connections on shutdown. |
| `server/test/health.test.js` | Exercise HTTP health responses and configuration validation without a running database. |
| `client/index.html`, `client/src/main.jsx`, `client/src/styles.css` | Mount the React shell and apply the baseline Tailwind styles. |
| `client/vite.config.js` | Configure the React and Tailwind build plugins. |
| Workspace package manifests | Declare each workspace’s scripts and dependencies. |
| `demo-api/README.md`, `docs/AI_USAGE.md` | Describe the demo scenarios and track the reserved Code0 activities and evidence. |

Express handles HTTP requests. Mongoose manages the database connection and will define the persistence models. Zod validates environment settings. Vitest runs the unit and HTTP tests, and Supertest sends requests to the Express app. React and React DOM render the client. Vite and its React plugin build it. Tailwind CSS and its Vite plugin generate the styles.

## Monitor management

Express routes delegate to controllers for Zod validation and response formatting. The monitor service checks the configured URL allowlist and updates the Mongoose monitor model. The JSON error handler is shared with the rest of the API. [Endpoint contract and URL policy](monitor-api.md)

Health checks remain in a separate collection, linked by monitor ObjectId and indexed by monitor and descending check time. Deleting a monitor removes its configuration and preserves its checks.

## Monitoring worker

The worker runs inside the backend process and shares one concurrency limit across scheduled and manual requests. It uses native Fetch and an Undici dispatcher for connection-time DNS validation. A separate Express demo service exposes controlled health modes. [Worker architecture and local verification](monitoring-engine.md)

## Incident detection

The worker applies a pure state transition to the latest persisted observation and the current check result. Health checks carry OPEN and RECOVER events, and read endpoints pair those events by the opening check ID. [Incident model and API](incident-api.md)

## Dashboard and analytics

The dashboard reads Express APIs through a shared fetch client. React Router separates the pages, TanStack Query handles polling and invalidation, and Recharts renders aggregated MongoDB history. Manual checks enter the same worker as scheduled checks. The demo controls are available through the Vite development proxy. [Dashboard setup and metric definitions](dashboard.md)
