# API conventions

One REST API (`/v1`) serves the web app, the mobile app and future integrations. Every endpoint has a zod request/response schema in `packages/contracts`, and OpenAPI 3.1 is generated from those schemas (`/v1/openapi.json`, docs UI at `/docs` in dev).

## Resources and URLs

- Plural nouns, nested at most one level under the course: `/v1/courses/{courseId}/assignments`. Child resources with their own ids are also addressable directly: `/v1/assignments/{id}`.
- **State changes are named actions**, never a PATCH of `status`:
  `POST /v1/submissions/{id}/submit`, `POST /v1/lab-submissions/{id}/request-correction`, `POST /v1/lab-submissions/{id}/verify`, `POST /v1/quiz-attempts/{id}/submit`, `POST /v1/grade-items/{id}/release`.
- `PATCH` updates editable fields only (JSON merge semantics). `PUT` is not used.
- JSON is camelCase. Timestamps are ISO-8601 UTC (`2026-12-28T04:30:00Z`). Ids are UUID strings.

## Authentication

| Endpoint                        | Notes                                                                                                                                                                                                                                        |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /v1/auth/login`           | `{ identifier, password }` → `{ accessToken, expiresIn, user }`. Web: the refresh token goes in an `httpOnly; Secure; SameSite=Strict` cookie scoped to `/v1/auth`. Mobile: sends `X-Client: mobile` and gets the `refreshToken` in the body |
| `POST /v1/auth/refresh`         | Rotates the refresh token. Reusing an old one revokes its whole family                                                                                                                                                                       |
| `POST /v1/auth/logout`          | Revokes the current session                                                                                                                                                                                                                  |
| `POST /v1/auth/password/forgot` | `{ email }` → `202 { resendAfterSec, expiresInSec }`, identical for every address. E-mails a 6-digit code (10 min, 5 guesses, one per minute, 5 per hour per account)                                                                        |
| `POST /v1/auth/password/verify` | `{ email, code }` → `{ resetToken, expiresInSec }`. Single-use ticket, 15 min. Wrong/expired/locked codes are `422` with `errors[0].code` = `incorrect` · `expired` · `locked`                                                               |
| `POST /v1/auth/password/reset`  | `{ resetToken, newPassword, confirmPassword }` → `204`. Signs out every session and e-mails a notice. A used or expired ticket is `422` on `resetToken`                                                                                      |
| `POST /v1/auth/accept-invite`   | Single-use token (not built yet)                                                                                                                                                                                                             |
| `GET /v1/me`                    | User, roles, global permissions, institution settings                                                                                                                                                                                        |

- Access token: `Authorization: Bearer <jwt>`, 15 minutes, with claims `sub`, `sid` (session id) and `iat`. **Roles are not trusted from the token**; they are loaded and cached per request (with an invalidation version on the user).
- Forgot password never reveals whether an address has an account: same body, same errors and attempt counts, and a minimum answer time (`RESET_MIN_RESPONSE_MS`, 400 ms). Codes are stored only as an HMAC keyed by the server secret; per-IP limit `RESET_RATE_LIMIT_PER_MIN` (10) on each step.
- Rate limits: login 5/min per IP+identifier with backoff, the general API 300/min per user, AI 20/min per user. Exceeding them returns `429` with a `Retry-After` header.

## Success responses

- Single resource: the object itself. `201` + `Location` on create. `204` for no content.
- Lists use **cursor pagination**:

```json
{ "data": [ ... ], "page": { "nextCursor": "eyJpZCI6...", "hasMore": true } }
```

Query: `?limit=25&cursor=...&sort=-dueAt&filter[status]=SUBMITTED&q=search`. Max `limit` 100.

- Mutable resources include `version` (int) and an `ETag`. Clients send `If-Match` on PATCH; a stale version returns `412 PRECONDITION_FAILED`, which prevents lost updates between web and mobile.

## Error format (RFC 9457 problem+json)

```json
{
  "type": "https://ailab.dev/errors/validation",
  "title": "Validation failed",
  "status": 422,
  "code": "VALIDATION_FAILED",
  "detail": "2 fields are invalid.",
  "errors": [
    { "path": "dueAt", "code": "too_small", "message": "Due date must be after the open date." }
  ],
  "traceId": "01JF..."
}
```

| Status | `code`                                                                | When                                                                   |
| ------ | --------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 400    | `BAD_REQUEST`                                                         | Malformed JSON or headers                                              |
| 401    | `UNAUTHENTICATED` / `TOKEN_EXPIRED`                                   | No or invalid token. `TOKEN_EXPIRED` → the client refreshes silently   |
| 403    | `FORBIDDEN`                                                           | Authenticated but lacks the permission                                 |
| 404    | `NOT_FOUND`                                                           | Missing **or not visible to the caller**                               |
| 409    | `INVALID_STATE_TRANSITION` / `CONFLICT` / `DUPLICATE`                 | State-machine violation, uniqueness                                    |
| 412    | `PRECONDITION_FAILED`                                                 | `If-Match` version mismatch                                            |
| 413    | `PAYLOAD_TOO_LARGE`                                                   | File or body over its limit                                            |
| 422    | `VALIDATION_FAILED` / `DEADLINE_PASSED` / `ATTEMPT_LIMIT_REACHED` / … | Domain rule rejected the request                                       |
| 429    | `RATE_LIMITED`                                                        | With `Retry-After`                                                     |
| 503    | `SERVICE_UNAVAILABLE`                                                 | AI/execution service not configured or down. `detail` explains which   |
| 500    | `INTERNAL`                                                            | Unexpected. A generic message plus `traceId` only, never a stack trace |

Domain error codes are a shared enum in `packages/contracts/src/errors.ts`, so web and mobile show the same messages.

## Idempotency

Operations that create or submit (`submit`, `start` attempt, file upload finalize, CSV import) accept an `Idempotency-Key: <uuid>` header. The server stores the key with the response for 24 hours. A retry with the same key returns the original response instead of duplicating it. Clients generate the key once per user action.

## File uploads (direct to storage)

1. `POST /v1/files/uploads` `{ fileName, mimeType, sizeBytes, purpose, contextId }` → the server checks permission, type and size → returns `{ uploadId, url, fields }` (a presigned POST, 10 min).
2. The client uploads the bytes directly to storage (progress bar, no API bottleneck).
3. `POST /v1/files/uploads/{uploadId}/complete` → the server verifies the object exists, its size and its sniffed MIME type, computes sha256 and creates a `file_asset`.
4. The `fileAssetId` is attached in the domain call (e.g. submit).
   Downloads: `GET /v1/files/{id}/download` → permission check → `302` to a 60-second presigned URL.

## Realtime

`GET /v1/events/stream` (SSE, authenticated with a short-lived stream ticket from `POST /v1/events/ticket`). Event types: `notification.created`, `submission.updated`, `labsubmission.updated`, `job.updated`. The payload holds ids and the new status; clients invalidate the matching TanStack Query keys and refetch. The server stays the source of truth.

## Time

`GET /v1/time` returns server time. Clients compute an offset for countdown displays, but **every deadline decision is made on the server**.

## Versioning

Breaking changes go in `/v2`. Additive changes (new optional fields or endpoints) stay in `/v1`. Clients must ignore unknown fields.
