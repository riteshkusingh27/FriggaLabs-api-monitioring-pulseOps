# Monitor management API

## Configure approved endpoints

Set `MONITOR_ALLOWED_URLS` in `server/.env` to a JSON array of exact URLs and restart the API. The default is an empty array. Replace the example public URL with one approved for your environment.

```dotenv
MONITOR_ALLOWED_URLS='["https://status.example.com/health","http://127.0.0.1:4000/health"]'
```

The allowlist compares canonical URLs, including the port, path, and query string. Public targets use HTTP or HTTPS and DNS hostnames. The fixed demo URL in the example is the only loopback exception, and it requires an explicit entry. A create, URL update, or resume request for an unapproved target receives HTTP 403. Monitor management sends no outbound probes.

When the worker is added, it must recheck the current allowlist before each probe. For public names, validate every resolved address and pin the connection to an approved public address so a second lookup cannot change the target. Reject private and special-use addresses. Disable automatic HTTP redirects with `redirect: 'manual'` when using Fetch, treat 3xx as failed checks, and never request their redirect destinations.

## Endpoints

| Method and path | Request | Successful response |
| --- | --- | --- |
| `POST /api/monitors` | JSON with required `name` and `url`. Optional fields are `description`, `intervalSeconds`, `timeoutMs`, `failureThreshold`, and `enabled`. | `201`, a `Location` header, and `{"data":{...}}` |
| `GET /api/monitors` | Optional `page` (default 1), `limit` (default 20, maximum 100), and `enabled` (`true` or `false`). | `200`, `{"data":[...],"meta":{"page":1,"limit":20,"total":1,"totalPages":1}}` |
| `GET /api/monitors/:id` | A MongoDB ObjectId. | `200` and `{"data":{...}}` |
| `PATCH /api/monitors/:id` | A nonempty JSON object containing configuration fields. Use the status endpoint to change `enabled`. | `200` and the updated monitor under `data` |
| `PATCH /api/monitors/:id/status` | `{"enabled":false}` to pause or `{"enabled":true}` to resume. | `200` and the updated monitor under `data` |
| `DELETE /api/monitors/:id` | A MongoDB ObjectId. | `204` with an empty body |

Pages are sorted by descending MongoDB ObjectId, and pagination totals reflect the selected filter. Deletion removes the monitor configuration and preserves existing health checks under the original ObjectId. Recreating an endpoint creates a new monitor ID. The history query can still use the original ID if a history feature is added later.

Invalid IDs, fields, and query parameters return HTTP 400 with an error and field details, such as `{"error":"Invalid request","details":[{"field":"id","message":"Use a valid MongoDB ObjectId."}]}`. Malformed JSON returns `400 {"error":"Malformed JSON"}`. A missing monitor returns `404 {"error":"Monitor not found"}`. A URL changed during resume can return HTTP 409 so the caller can retry.

## PowerShell example

Start the API with an allowlist that includes `https://status.example.com/health`. Run these requests against your local instance.

```powershell
$monitors = 'http://127.0.0.1:3000/api/monitors'
$configuration = @{
  name = 'Status API'
  url = 'https://status.example.com/health'
} | ConvertTo-Json
$created = Invoke-RestMethod -Method Post -Uri $monitors -ContentType 'application/json' -Body $configuration
$detail = "$monitors/$($created.data._id)"

Invoke-RestMethod -Uri "${monitors}?page=1&limit=10&enabled=true"
Invoke-RestMethod -Uri $detail
Invoke-RestMethod -Method Patch -Uri $detail -ContentType 'application/json' -Body '{"timeoutMs":2500}'
Invoke-RestMethod -Method Patch -Uri "$detail/status" -ContentType 'application/json' -Body '{"enabled":false}'
Invoke-RestMethod -Method Patch -Uri "$detail/status" -ContentType 'application/json' -Body '{"enabled":true}'
Invoke-RestMethod -Method Delete -Uri $detail
```

The first response includes the generated ID, timestamps, and the default 60-second interval, 5,000 ms timeout, failure threshold of three, and enabled state. The update returns `timeoutMs: 2500`. The status requests return `enabled: false` and then `enabled: true`. The delete has no response body. A subsequent GET for the same ID returns HTTP 404.
