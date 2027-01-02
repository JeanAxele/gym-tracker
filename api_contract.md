# API Contract

Checked against the routers in `backend/app/*/routes.py`. The running backend
serves the full generated schema at `/docs`.

- Base URL: `/api`
- Auth: `Authorization: Bearer <jwt>` on every endpoint except `GET /health`,
  `POST /auth/register` and `POST /auth/login`. `GET /export/workouts` takes the export token instead
  (see [Training export](#training-export)).
- Success status is 200 unless the table says 201. Deletes return 200 with `data: null`.

## Response format

```json
{ "success": true, "data": {}, "error": null }
```

Errors use the same envelope with `success: false`, `data: null` and a message in `error`:

| Status | Meaning |
| --- | --- |
| 401 | Wrong credentials, missing or expired token, invalid or revoked export token |
| 404 | Not found, or owned by another user (never 403) |
| 409 | Conflict: email, exercise, synonym or template name already used, or a sync conflict |
| 422 | Validation error. Request-schema errors also include a `details` array (`NaN` and `Infinity` are echoed as strings). A number beyond the database range, such as a huge id in the URL, gives `Value out of range`. Text that is not valid Unicode, such as a lone `\ud800`, a null character in a password, and a year `0000` or a time that does not fit in UTC on workouts, sync and export are also a 422 |
| 429 | Too many `/assistant/interpret` calls (default 20 per minute per user) |

## Auth

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/auth/register` | 201. `{ email, password }`, password 8–128 characters. The email is stored lowercase and compared ignoring case |
| POST | `/auth/login` | Returns `{ access_token, token_type }`. The email is compared ignoring case; if older accounts differ only by case, the exact email is tried first and the password decides |
| GET | `/auth/me` | Current user |

## Exercises

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/exercises` | Active global exercises plus the caller's own |
| GET | `/exercises/last-weights` | `?ids=1,2&exclude_workout_id=3`. Latest `weight_kg` per exercise, `null` if none |
| POST | `/exercises/resolve` | `{ query, locale? }`. Exact name or synonym: `resolved`, `ambiguous` or `not_found`, always HTTP 200 |
| POST | `/exercises` | 201. Personal exercise. `name` and `primary_tracking_type` (`reps`, `duration`, `distance`) required; `secondary_tracking_types`, `muscle_group`, `synonyms` optional |
| PATCH | `/exercises/{exercise_id}` | Personal only. Tracking cannot change once a set is recorded |
| POST | `/exercises/{exercise_id}/archive` | Personal only, idempotent. There is no DELETE |

## Workouts

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/workouts` | Summaries, newest first, no pagination |
| GET | `/workouts/active` | Summaries with `ended_at` null; always a list |
| POST | `/workouts` | 201. `{ name, date?, exercises? }`. Without sets it is active; with sets it is stored as already completed. The name is trimmed and cannot be blank |
| POST | `/workouts/sync` | Offline synchronization, see below |
| GET | `/workouts/{workout_id}` | Full detail plus `revision` |
| PUT | `/workouts/{workout_id}` | Full update; matched child ids are kept, omitted children are removed |
| PATCH | `/workouts/{workout_id}` | `name` and `date` only |
| DELETE | `/workouts/{workout_id}` | Deletes the workout with its exercises and sets |
| POST | `/workouts/{workout_id}/complete` | Sets `ended_at` once; idempotent |
| POST | `/workouts/{workout_id}/exercises` | 201. `{ exercise_id, order_index? }`, creates no sets |
| POST | `/workouts/{workout_id}/exercises/reorder` | `{ ids }`: all the workout exercise ids in the new order |
| POST | `/workouts/{workout_id}/save-as-template` | 201. Optional `{ name }`. Targets come from the recorded sets |
| DELETE | `/workout-exercises/{workout_exercise_id}` | Removes the exercise and its sets |

## Sets

There is no `POST /sets` and no `PUT /sets/{id}`.

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/workout-exercises/{workout_exercise_id}/sets` | 201. Creates one set |
| POST | `/workout-exercises/{workout_exercise_id}/sets/reorder` | `{ ids }`: all the set ids in the new order |
| PATCH | `/sets/{set_id}` | Partial update |
| DELETE | `/sets/{set_id}` | Deletes one set |

Set fields, all optional except the primary metric of the exercise:

- `reps`, `duration_seconds`, `distance_meters`: integers greater than 0. The app stops at 9999 reps,
  24 hours and 1000 km; the API does not.
- `weight_kg`: 0 or more, below 10000, at most 2 decimals. 0 is different from `null`.
- `rpe`: 0–10 in steps of 0.5. `rir`: 0–5, where 5 means "5+".
- `set_type`: `warmup`, `working` (default) or `dropset`.
- `order_index`: position, defaults to the end.

## Templates

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/templates` | Global templates plus the caller's own, summaries only |
| POST | `/templates` | 201. `{ name, exercises? }`, each exercise with `exercise_id`, `target_sets` (1 or more; the app's form stops at 99, the API does not) and optional min/max target pairs, where one without the other gives 422 |
| POST | `/templates/resolve` | `{ query, scope? }`, scope `any` (default), `personal` or `global`. Same statuses as exercise resolve |
| GET | `/templates/{template_id}` | Full detail |
| PATCH | `/templates/{template_id}` | Personal only. Sending `exercises` replaces the whole list |
| DELETE | `/templates/{template_id}` | Personal only. Workouts already started keep their plan |
| POST | `/templates/{template_id}/personalize` | 201. Copies a global template. Optional `{ name }` |
| POST | `/templates/{template_id}/start` | 201. Creates an active workout with `planned_*` values and no sets |

## Assistant

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/assistant/interpret` | `{ text, workout_id?, focus_workout_exercise_id?, locale? }`, text up to 500 characters. Never writes |
| POST | `/assistant/execute` | `{ commands }`, at most 8 by default. Runs them in order and stops at the first one that fails |

- `interpret` answers with `status` = `ready`, `needs_clarification`, `unknown`, `unavailable` or
  `error`. An exercise that is not in the catalog gives `unknown` with
  `reason: "exercise_not_found"` and its name in `candidates`.
- `needs_clarification` with `reason: "workout_exercise"` means the phrase did not say which exercise
  of the workout it is about. Its `candidates` are the exercises of the workout: send the same `text`
  again with the chosen `id` as `focus_workout_exercise_id`.
- Command types: `create_session`, `add_exercise`, `record_set`, `finish_session`, `start_template`.
- `execute` answers with `status` = `executed`, `needs_clarification` or `error`. Commands already
  run before a failure are listed in `executed` and are not rolled back.

## Training export

Read-only data for a report, opened by its own token instead of the account's.

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/export/token` | JWT | `{ active, created_at }`, never the token |
| POST | `/export/token` | JWT | 201. `{ active, created_at, token }`. The token is shown only here; creating a new one stops the old one |
| DELETE | `/export/token` | JWT | Revokes it, idempotent |
| GET | `/export/workouts` | Export token | `?from=YYYY-MM-DD&to=YYYY-MM-DD`, both included and optional. Without `from` it covers the 28 days up to `to` (or today); `from` after `to` gives 422 |

- The export token (`gte_...`) goes in `Authorization: Bearer`, never in the URL. It opens only
  `GET /export/workouts`, and the login JWT does not open that endpoint. It has no expiry.
- Answer: `{ from_date, to_date, workouts }`, oldest first. Each workout has `date`, `name`, `completed`,
  `duration_minutes` (`null` when unknown or still active) and `exercises`, each with `name`, `muscle_group`,
  `tracking_type` and its recorded `sets` (the set fields above, without `order_index`). `to_date` is `null`
  when `to` is not sent. No email or ids.

## Health

`GET /health` returns `{ status, env }`.

## Offline workout synchronization

`GET /api/workouts/{id}` includes an opaque `revision` for the workout and its recorded sets. `POST /api/workouts/sync` accepts a JWT-scoped operation with:

- `operation_id`, a UUID that the client keeps unchanged across retries.
- `workout`, the full `WorkoutUpdate` snapshot, or `null` to delete. Existing child IDs are explicit. Omitted child IDs create new rows.
- `workout_id` and `base_revision` for an existing workout. Omit both for creation and provide `started_at`. The optional `ended_at` records completion. If both times are sent, an `ended_at` before `started_at` gives HTTP 422; on an existing workout sent without `started_at`, an earlier end is raised to the stored start. `source_template_id` may be supplied on creation.

The response envelope contains `data.workout`, the canonical workout with its new revision, or `null` after a delete. The mutation and receipt commit in one transaction. The same UUID and payload return the original result. A stale revision or a UUID reused with different data returns HTTP 409. A missing or inaccessible workout returns HTTP 404. The client retains pending changes for recovery. On a stale revision the app reads the workout again: if the server only gained sets or exercises, it merges them with the local changes and sends a new operation; any other difference is left to the user.
