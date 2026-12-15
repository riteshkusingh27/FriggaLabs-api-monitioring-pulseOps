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
| `demo-api/README.md`, `docs/AI_USAGE.md` | Record the planned demo scenarios and track the reserved Code0 activities and evidence. |

Express handles HTTP requests. Mongoose manages the database connection and will define the persistence models. Zod validates environment settings. Vitest runs the unit and HTTP tests, and Supertest sends requests to the Express app. React and React DOM render the client. Vite and its React plugin build it. Tailwind CSS and its Vite plugin generate the styles.

## Monitor management

Express routes delegate to controllers for Zod validation and response formatting. The monitor service checks the configured URL allowlist and updates the Mongoose monitor model. The JSON error handler is shared with the rest of the API. [Endpoint contract and URL policy](monitor-api.md)

Health checks remain in a separate collection, linked by monitor ObjectId and indexed by monitor and descending check time. Deleting a monitor removes its configuration and preserves its checks.

## Next phases

1. Add the worker with bounded concurrency and one active check per monitor. Enforce the allowlist and destination policy before probes, disable redirects, and store actual checks.
2. Use the configured failure threshold, which defaults to three, to open one incident per outage. Resolve the incident on the next successful check.
3. Add Recharts and the dashboard once the worker has stored real check history. Build the standalone demo API so success, failure, and timeout behavior can be exercised on demand.
