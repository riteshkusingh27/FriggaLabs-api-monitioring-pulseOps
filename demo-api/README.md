# Demo API

From the repository root, run `npm.cmd run dev:demo`. The Express service listens on `127.0.0.1:4000` for local demonstrations. This development command enables mode changes. The ordinary demo start command serves health responses with the controls disabled.

`GET /health` returns HTTP 200 in healthy mode, HTTP 503 in unavailable mode, or waits eight seconds in slow mode. Set the mode with `POST /mode` and a JSON body containing `"mode": "healthy"`, `"mode": "unavailable"`, or `"mode": "slow"`. The mode starts healthy on every launch. [End-to-end demonstration](../docs/monitoring-engine.md)

The local API also serves `/health/01` through `/health/49`. All 50 health paths share the demo mode, so a single mode change affects every registered demo monitor. Add each desired URL to the exact allowlist.
