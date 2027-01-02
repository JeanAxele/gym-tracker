# AI HANDOFF — Gym Tracker

> **Purpose of this file.** This is the permanent, self-contained context document for any AI coding
> agent joining this project with **zero** access to previous conversations. It records what is
> *actually implemented today*, the *locked* domain decisions that must not be re-litigated, the known
> technical debt, and the exact next task.
>
> **Branch:** `main` · **Last verified:** 2027-01-02 (code; the `gym.db` figures in §6 are still those of 2026-09-07)
>
> **Project state:** **Phase 1 — Alembic Foundation: COMPLETED** (§2.9) ·
> **Phase 2 — Exercise Domain: COMPLETED** (§2.10) ·
> **Phase 3 — Set & Tracking: COMPLETED** (§2.11) ·
> **Phase 4 — Templates: COMPLETED** (§2.12) ·
> **Phase 5 — Granular Session/Set APIs: COMPLETED** (§2.13) ·
> **Phase 6 — Frontend adaptation: COMPLETED** (§2.14) ·
> **Phase 7 — Stabilization & Tests: COMPLETED** (§2.15) ·
> **Phase 8 — AI Readiness: COMPLETED** (§2.16) ·
> **Phase 9 — Voice Assistant: COMPLETED** (§2.17).
> Alembic owns schema evolution: baseline **`f3f47238398b`**, head **`c4e8b7a15d20`**.
> No Phase 6/7/8/9 migration; three came later: `49c73a76d1a4` (sync receipts),
> `a7c1d52e9b34` (boxing and stretching exercises) and `c4e8b7a15d20` (export tokens).
> Runtime SQLite `PRAGMA foreign_keys=ON` is enabled in `app/core/database.py` (`make_engine`); Alembic stays FK-off.
> Backend pytest + frontend Vitest + `npm run build` + Playwright E2E are the gates.
> Planned roadmap is complete. Remaining work is unscheduled product follow-up
> (§2.18–§2.20, §9). This is **not** a production-readiness claim.
>
> This document deliberately records **no commit hash**. Git is the source of truth for revision
> history — run `git log`/`git status` if you need it. Describe state semantically here so this file
> does not need editing after every commit.
>
> **Reading rules for the next agent:**
> 1. Section 2 (implementation state) describes reality. Section 4 (locked decisions) describes the
>    agreed *target* design. Do not confuse the two.
> 2. Anything in Section 4 is **decided**. Implement it; do not redesign it.
> 3. Section 9 lists things that are explicitly out of scope right now.
> 4. Several `TODO` comments in the codebase predate the locked decisions and are **wrong**. See §5.

---

# 1. PROJECT OVERVIEW

## Purpose

Gym Tracker is a **mobile-first personal gym training tracker**. A user logs in, picks exercises from
a catalog, and records what they actually performed (sets, reps, load). The long-term goal is to also
manage reusable **workout templates** (planned intent) separately from **workout sessions**
(actual performance), and eventually add an AI/voice logging layer.

Primary target device: **Galaxy S21-class phone** (mobile-first, not desktop-first). Dark mode is a
first-class concern.

## Current backend stack

| Concern | Choice |
|---|---|
| Language | **Python 3.13.2** (venv at `backend/.venv`) |
| Framework | FastAPI 0.115.0 |
| ORM | SQLAlchemy 2.0.35, **legacy `Column(...)` declarative style** (not `Mapped[]`/`mapped_column`) |
| Validation | Pydantic 2.9.2 + `pydantic-settings` 2.5.2 |
| Auth | JWT bearer HS256 via `PyJWT`; password hashing via `passlib[bcrypt]` with **`bcrypt` pinned to 4.0.1** (passlib 1.7.4 breaks on bcrypt ≥ 4.1 — do not bump it casually; the reason is documented in `requirements.txt`) |
| Server | uvicorn 0.30.6 |
| Migrations | **Alembic 1.13.3** — baseline `f3f47238398b`, head `c4e8b7a15d20`; `create_all()` removed from startup (see §2.9–§2.13) |
| Tests | **pytest 8.3.3 + httpx 0.27.2** — isolated temp SQLite, Alembic upgrade + real seeder (`backend/tests/`). Never uses `gym.db`. |

## Current frontend stack

| Concern | Choice |
|---|---|
| Framework | React 18.3.1 + Vite 5.4.8 |
| Language | **JavaScript / JSX only — no TypeScript** |
| Styling | TailwindCSS 3.4.13 (+ `tailwindcss-animate`) with shadcn-style CSS variables (`frontend/src/styles/global.css`) |
| Components | Hand-rolled primitives in shadcn *style*; the shadcn CLI is **not** installed. Icons via `lucide-react` |
| Routing | `react-router-dom` 7.18 |
| Forms | React Hook Form 7.53 + Zod 3.23 |
| Tests | **Vitest 2.1** on `src/lib` and `src/offline` (`npm test`), `npm run build`, and **Playwright** in `e2e/` |
| Offline | Installable PWA: generated `sw.js`, IndexedDB workout store (`src/offline/`), see §2.18 |
| Language | `src/lib/i18n.js` + `it.js`: English by default, Italian by choice |
| HTTP | Axios 1.7, single client with interceptors |
| State | React Context (`AuthContext`, `ThemeContext`) |
| Path alias | `@` → `frontend/src` (configured in both `vite.config.js` and `jsconfig.json`) |

## Current database

**SQLite**, file `backend/gym.db` (git-ignored, **contains real data** — see §6).
`DATABASE_URL` is configurable; `Settings.is_sqlite` exists so a future PostgreSQL swap needs only an
env change. Nothing PostgreSQL-specific is in use today.

## Main architectural structure

**Modular monolith.** Backend is split by domain module, each module holding its own
`models / schemas / service / routes`:

```
backend/
  alembic.ini          # Alembic config; sqlalchemy.url intentionally blank
  alembic/             # migration environment
    env.py             # reads DATABASE_URL from app settings; target_metadata = Base.metadata
    versions/          # f3f47238398b -> da9c526717c0 -> 88e993067758 -> 68505223da63 -> 0153e917bf85
                       #   -> 49c73a76d1a4 -> a7c1d52e9b34 -> c4e8b7a15d20
  scripts/seed_db.py   # CLI seeding entrypoint (NOT under app/)
  app/
    main.py            # app factory: CORS, model imports, router mounting (no create_all)
    core/              # config, database, dependencies, exceptions, response envelope, security
    auth/              # User model, register/login/me
    exercises/         # Exercise + ExerciseTracking + ExerciseSynonym, normalization, read+write API
    workouts/          # Workout + WorkoutExercise + Set (Session) + sync.py (offline sync)
    templates/         # Template + TemplateExercise (intent only)
    commands/          # validated commands (§2.16)
    assistant/         # interpret / execute, rules + optional OpenAI (§2.17)
    export/            # read-only training export + its token (§2.20)
    seed/              # global exercise catalog + idempotent slug-keyed seeder
```

Hard rules already followed by the codebase:

- `service.py` contains business logic and **never imports FastAPI primitives**.
- `routes.py` is thin: dependency injection + call service + wrap in response envelope.
- Every API response is wrapped as `{ "success": bool, "data": any, "error": str|null }` via
  `app/core/response.py` and the global exception handlers in `app/core/exceptions.py`.
- All routers are mounted under `/api`.

---

# 2. CURRENT IMPLEMENTATION STATE

> The behavioral parts (§2.1–§2.8, §2.16–§2.20) were **checked against the code on 2027-01-02**.
> §2.9–§2.15 are the delivery records of each phase and describe the state at that time.
> **Planned functionality is marked explicitly and is NOT implemented.**

## 2.1 Authentication — IMPLEMENTED

- `POST /api/auth/register` → creates user, 201, returns `UserOut`.
- `POST /api/auth/login` → returns `{ access_token, token_type }`.
- `GET /api/auth/me` → returns current user, requires bearer token.
- Emails are case-insensitive: register stores the address lowercase, and lookups use
  `lower(email)` so older mixed-case rows still log in. If two older accounts differ only by case,
  login tries the exact email first and the password decides, so both stay reachable.
  Stored emails are never rewritten.
- Password hashing via passlib/bcrypt; JWT signed HS256 with `sub = user.id`, expiry from
  `JWT_EXPIRE_MINUTES` (default 60).
- `app/core/dependencies.py::get_current_user` resolves the bearer token to a `User`.
- Every workouts/exercises endpoint requires authentication.
- Ownership is enforced in the service layer: all workout queries filter by `user_id`, and a workout
  belonging to another user raises `NotFoundError` (deliberately not `403`, to avoid leaking existence).

**NOT implemented:** refresh tokens, logout server-side/token revocation, password reset, email
verification, roles/permissions, rate limiting (only `/assistant/interpret` has one, §2.17).

## 2.2 Exercises — IMPLEMENTED (Phase 2)

The exercise domain from §4.5 is implemented. Full delivery detail is in **§2.10**; this is the
behavioral summary.

- **Ownership.** `Exercise.user_id IS NULL` = global (visible to every authenticated user);
  `user_id = <owner>` = personal (visible only to its owner). Global exercises carry a stable unique
  `slug`; personal ones have `slug = NULL` and are identified by `Exercise.id`.
- **`GET /api/exercises`** returns *active globals + the caller's active personal exercises*, ordered
  by `muscle_group, name` with unclassified (NULL muscle group) entries last. It never exposes
  another user's exercises. Still no pagination, search, or filters.
- **Write endpoints (personal only):** `POST /api/exercises`,
  `PATCH /api/exercises/{id}`, `POST /api/exercises/{id}/archive`. There is **no DELETE** — archiving
  is a soft state change. Editing or archiving a *global* exercise is rejected with a 422.
- **Minimum creation payload = `name` + `primary_tracking_type`.** `muscle_group` is nullable, and
  `secondary_tracking_types` / `synonyms` are optional.
- **Tracking is relational** (`exercise_tracking`): exactly one primary metric and zero or more
  secondaries per exercise, drawn from `reps | duration | distance`. **Weight is not a tracking
  type.**
- **Normalized names.** `name_normalized` is persisted (trim → lowercase → collapse whitespace runs).
  The display `name` is stored whitespace-collapsed but case-preserving.
- **Uniqueness.** A user cannot have two personal exercises with the same normalized name (409).
  Different users may reuse the same normalized name, and a personal name may reuse a global one.
  The old globally-unique raw-name index is gone.
- **Synonyms** (`exercise_synonyms`) with the same normalization. A personal synonym may reuse a
  global synonym's text.
- **Resolver** (`service.resolve_exercise` + **`POST /api/exercises/resolve`**): personal
  exact name → personal synonym → global exact name → global synonym. Several *distinct*
  Exercises at the same level return `ambiguous` rather than an arbitrary pick. Optional
  `locale` filters synonym levels only. Exact match only — no fuzzy/substring. HTTP 200
  for `resolved` / `ambiguous` / `not_found` (§2.16).
- **Tracking freeze.** Personal tracking is editable until the exercise has at least one persisted
  Set (via `Exercise → WorkoutExercise → Set`); afterwards a tracking *change* is rejected while name
  and metadata stay editable. Re-sending an unchanged tracking configuration is not a change.
- **Archiving** sets `is_active = False`. The row stays in the database, historical
  `WorkoutExercise` rows keep resolving and are never rewritten, and the exercise disappears from
  listings and can no longer be added to a workout. Idempotent; no restore endpoint, no UI.
- **Created, then offline:** `createExercise` also adds the new exercise to the catalog snapshot on the
  phone (`addToSnapshot`), so it can be picked before the next online read.
- **Seeding** is keyed by `slug`, not `name`, and only ever inserts what is missing (§2.10). The
  catalog is 35 global exercises across 8 groups: the 23 seeded ones (Legs 6, Arms 4, Back 4,
  Chest 3, Core 3, Shoulders 3; 26 synonyms) plus 12 measured in time that migration
  `a7c1d52e9b34` inserts (Boxing 4, Stretching 8; 25 synonyms). New predefined exercises go in a
  migration, because a deploy runs migrations and not the seeder.

**NOT implemented:** equipment, movement pattern, exercise type, difficulty, multiple muscle groups,
media/images, restore endpoint, exercise search/filter endpoints, fuzzy name search, and any
edit/archive UI (creation is in the picker). Locale is stored and optionally honored
by the resolver; every predefined synonym is stored as `en`, the Italian ones included.

## 2.3 Workouts / Sessions — IMPLEMENTED AS THE PERFORMED SESSION

`Workout` remains the performed Session. Templates are a **separate** entity (§2.12).
A Session started from a Template is still a `Workout`; it carries optional provenance
(`source_template_id`) and a frozen plan on each `WorkoutExercise.planned_*`. Ad-hoc
Sessions (the existing 8, and `POST /api/workouts`) leave those columns NULL.

Session clocks (Phase 5): timezone-aware `started_at` (NOT NULL) and nullable
`ended_at`. `ended_at IS NULL` = active; non-NULL = completed. There is no status
enum. `date` remains the training calendar day and is independently editable.
Editing a completed Session never rewrites `ended_at` or `started_at`.

Endpoints (all auth-scoped to the current user):

| Method | Path | Behavior |
|---|---|---|
| GET | `/api/workouts` | list, ordered `date DESC, created_at DESC`, no nested tree, no pagination |
| POST | `/api/workouts` | create with optional nested exercises + sets, 201. Nested Sets → retrospective completed (date-midnight UTC sentinel). No Sets → active (`started_at=now`, `ended_at` NULL) |
| GET | `/api/workouts/active` | active Sessions only, always a list (§2.16) |
| POST | `/api/workouts/sync` | offline synchronization with revision and receipt (§2.18) |
| GET | `/api/workouts/{id}` | full nested detail plus `revision`, eager-loaded via `selectinload` (`populate_existing`) |
| PUT | `/api/workouts/{id}` | **in-place reconcile** of scalars + nested tree; matched child ids stay |
| PATCH | `/api/workouts/{id}` | name/date only; clocks and children untouched |
| DELETE | `/api/workouts/{id}` | deletes workout + cascade children, returns 200 with `data: null` |
| POST | `/api/workouts/{id}/complete` | set `ended_at = now(UTC)` if NULL; idempotent |
| POST | `/api/workouts/{id}/exercises` | attach one catalog exercise, zero Sets |
| POST | `/api/workouts/{id}/exercises/reorder` | permutation of existing WE ids; ids unchanged |
| POST | `/api/workouts/{id}/save-as-template` | derive a personal Template from recorded Sets (§2.12) |

Implementation notes that matter:

- `get_workout` uses `selectinload` for `exercises` → `exercise` and `exercises` → `sets`, so the
  detail read is a small fixed number of queries (no N+1).
- `_validate_exercise_ids(db, user_id, ids)` batch-validates all referenced `exercise_id`s in one
  query and raises `ValidationError` listing the rejected ids. Since Phase 2 it is **ownership- and
  archive-aware**: an id is valid only if the exercise is active *and* either global or owned by the
  caller. Another user's exercise, an archived exercise and a nonexistent id are all reported
  identically as "Unknown exercise_id(s)", so the error never confirms that someone else's exercise
  exists. Reads (`get_workout`) deliberately do **not** filter, so history stays readable.
- `order_index` is optional in the payload and falls back to the array position.
- **`update_workout` reconciles in place** (Phase 5). Child `id`s are authoritative: a
  supplied id must belong to this Session or the write is NotFound. Omitted ids are
  **new rows**. When the whole tree omits ids (legacy client), a temporary fallback
  matches unique `exercise_id`s and same-count Sets by order; duplicate exercises or a
  Set count change is **rejected** rather than guessing. New attaches are
  archive/ownership-checked; already-attached archived exercises stay editable.
  Omitted `planned_*` is preserved on the matched row. Clocks and
  `source_template_id` are never rewritten. The current editor now plumbs child ids
  through form state (non-visual). Live ID gaps (WE `max=32` / 17 rows; Set `max=98`
  / 58 rows) are the fingerprint of **pre-Phase-5** PUT churn. Ad-hoc
  `POST /api/workouts` still leaves `planned_*` NULL.

**NOT implemented:** notes, per-session duration, pagination. Granular child APIs: §2.4 / §2.13.
Templates: §2.12. Frontend adaptation: Phase 6.

## 2.4 Sets — IMPLEMENTED (Phase 3)

The Set-side tracking model from §4.3 / §4.4 is implemented. Full delivery detail is in **§2.11**.

- `Set` has: `id`, `workout_exercise_id`, nullable `reps`, nullable `weight_kg` (`NUMERIC(6,2)`),
  nullable `duration_seconds`, nullable `distance_meters`, nullable `rpe` (`NUMERIC(3,1)`),
  nullable `rir`, `set_type` (`warmup | working | dropset`, default **`working`**), `order_index`.
- `weight_kg = 0` is valid and distinct from NULL. Weight is **not** a tracking type and is never
  required by tracking validation.
- Write validation (service layer only): every recorded Set must carry the parent Exercise's
  **primary** tracking metric (`reps` / `duration_seconds` / `distance_meters`). Secondaries are
  optional. Unconfigured extra metrics are allowed. Historical rows are **not** re-validated on
  read — `get_workout` still returns the pre-Phase-3 plank set (id 38) that has no
  `duration_seconds`.
- Nested workout `SetIn` / `SetOut` use canonical `weight_kg` only. The temporary
  `weight` alias was retired in Phase 6. RPE/RIR are accepted and returned but have
  no UI.
- Granular Set APIs (Phase 5): `POST /api/workout-exercises/{id}/sets`,
  `PATCH /api/sets/{id}`, `DELETE /api/sets/{id}`, plus
  `POST /api/workout-exercises/{id}/sets/reorder`. Ownership is resolved through
  `Set → WorkoutExercise → Workout.user_id`. Cross-user access is 404.
  `order_index` is compacted to `0..N` after insert/delete/reorder. Sibling
  rows are never recreated. Primary-metric validation runs on every new or
  edited Set. Historical set 38 stays readable; editing it without
  `duration_seconds` is still 422.

Frontend Set writes (`frontend/src/api/sets.js`) edit the local copy, which syncs through
`POST /workouts/sync` (§2.18). The granular routes are used by the voice undo
(`DELETE /sets/{id}`, `DELETE /workout-exercises/{id}`). Do not reintroduce
`POST /sets` or `PUT /sets/{id}`.

## 2.5 Frontend pages / features — IMPLEMENTED

Routing (`src/routes/AppRoutes.jsx`, with `ProtectedRoute` / `PublicRoute` guards):

| Route | Page | Notes |
|---|---|---|
| `/login` | `LoginPage` | public-only; authenticated users are redirected to `/home` |
| `/register` | `RegisterPage` | public-only |
| `/` | — | protected; **redirects to `/home`** (`<Route index>` → `<Navigate to="/home" replace />`) |
| `/home` | `HomePage` | protected — this is the real home route, **not** `/` |
| `/workouts/new` | `StartWorkoutPage` | protected — name/date only, then active Session |
| `/workouts/:id` | `WorkoutDetailPage` | protected |
| `/workouts/:id/edit` | `WorkoutEditorPage` | protected, live Session editor |
| `/templates` | `TemplatesPage` | protected — global vs My Templates |
| `/templates/new` | `TemplateEditorPage` | protected |
| `/templates/:id` | `TemplateDetailPage` | protected |
| `/templates/:id/edit` | `TemplateEditorPage` | protected, personal only |
| `*` | `NotFoundPage` | |

Working features:

- **Auth flow**: `AuthContext` with `login/register/logout`, token in `localStorage`
  (`src/utils/storage.js`). A known account opens at once and `/auth/me` is checked in the background.
  A `401` does not sign out while the account is known on the phone: local data stays usable and
  `SyncStatus` asks to sign in again.
- **Response unwrapping**: the Axios interceptor unwraps `{success,data,error}` so API modules return
  `data` directly and throw `Error(error)` on failure. When the server is unreachable, or answers 401
  or 5xx, supported reads return the snapshot saved on the phone (`src/offline/snapshots.js`).
- **Theme system**: system / light / dark with `localStorage` persistence and an anti-FOUC inline
  script in `index.html`; `ThemeToggle` in the header.
- **Layout**: `AppShell` + `Header` + `BottomNav`, mobile-first with safe-area padding.
- **Workout list**: `WorkoutList` / `WorkoutCard` on `HomePage`.
- **Workout editor**: live Session screen. Every change (name, date, exercises, order,
  Sets, finish) is written to the local store and synced (§2.18). Client-side planned
  draft rows are created from `planned_*` and are **not** persisted until the user
  taps the check mark or changes a value. Finishing with unlogged planned Sets, or
  with no Sets at all, asks for confirmation (`finishWarningText` in `lib/tracking.js`,
  `FinishWarning`; the detail page uses the same). Plus starts an active Session.
- **Local limits** (`setRowError` in `lib/tracking.js`, `isWorkoutDate` in `utils/format.js`): 9999 reps,
  24 h, 1000 km, weight below 10000 kg, years 1970–2100. They are as strict as the backend or stricter,
  because a value the server refuses would block the sync of the whole workout. A logged Set whose
  primary value is deleted shows an error and keeps the old value until it is corrected or deleted.
- **Workout detail**: tracking-aware set lines (`weight_kg`, duration, distance),
  planned hints, totals and volume, "New record" badge, Finish Workout, Save as My Template.
- **Templates**: list (global vs My Templates), start, personalize, personal
  create/edit/delete, save-Session-as-template. The form allows 1–99 target Sets and explains a
  missing minimum or maximum (`lib/validators.js`); the API itself has no upper limit.
- **Exercise picker**: grouped catalog plus in-picker personal create
  (name + primary tracking + optional extras / muscle group).
- **UI primitives**: `AppButton`, `AppInput`, `AuthCard`, `PageContainer`, `LoadingScreen`,
  `StatusView` (empty/error states), `Modal`, `Label`.
- **Voice assistant (Phase 9):** mic on Session editor + Home; `VoiceAssistantSheet`
  with typed fallback; Web Speech API one-shot recognition (`it-IT` / `en-US`).
- **Hands-free voice mode**: Home and active Session editor (§2.19).
- **Rest timer, round timer, history, settings**: §2.20.
- **Hooks** (`src/hooks/`): auth, theme, async, online status, local history, metric drafts,
  rest and round timers, speech recognition, voice workout.

**NOT implemented:** archive/restore UI, charts, profile page (the Settings sheet in the
header only holds the app and voice languages and the export token), RPE/RIR/`set_type` UI.

## 2.6 API structure — CURRENT SURFACE

```
GET    /api/health
POST   /api/auth/register
POST   /api/auth/login
GET    /api/auth/me
GET    /api/exercises
GET    /api/exercises/last-weights
POST   /api/exercises/resolve
POST   /api/exercises
PATCH  /api/exercises/{exercise_id}
POST   /api/exercises/{exercise_id}/archive
GET    /api/workouts
GET    /api/workouts/active
POST   /api/workouts
POST   /api/workouts/sync
GET    /api/workouts/{workout_id}
PUT    /api/workouts/{workout_id}
PATCH  /api/workouts/{workout_id}
DELETE /api/workouts/{workout_id}
POST   /api/workouts/{workout_id}/complete
POST   /api/workouts/{workout_id}/exercises
POST   /api/workouts/{workout_id}/exercises/reorder
POST   /api/workouts/{workout_id}/save-as-template
DELETE /api/workout-exercises/{workout_exercise_id}
POST   /api/workout-exercises/{workout_exercise_id}/sets
POST   /api/workout-exercises/{workout_exercise_id}/sets/reorder
PATCH  /api/sets/{set_id}
DELETE /api/sets/{set_id}
GET    /api/templates
POST   /api/templates
POST   /api/templates/resolve
GET    /api/templates/{template_id}
PATCH  /api/templates/{template_id}
DELETE /api/templates/{template_id}
POST   /api/templates/{template_id}/personalize
POST   /api/templates/{template_id}/start
POST   /api/assistant/interpret
POST   /api/assistant/execute
GET    /api/export/token
POST   /api/export/token
DELETE /api/export/token
GET    /api/export/workouts      (export token, not the JWT)
```

That is the complete list. All responses use the `{success, data, error}` envelope.
Interactive docs: `http://localhost:8000/docs`.

## 2.7 Tests — IMPLEMENTED (Phase 7)

**Backend** (`backend/tests/`, run from `backend/`): `pytest` + `TestClient`/`httpx`.
`conftest.py` points `DATABASE_URL` at a temp SQLite file **before** importing the
app, runs `alembic upgrade head`, then `run_seed`. Live `gym.db` is asserted out.

Coverage is contractual, not percentage-driven: auth/ownership 404s, exercise
isolation/freeze/archive, primary tracking + set 38 grandfathering, granular
stable IDs + compact `order_index`, unused PUT (ID-bearing keep / ID-less
ambiguous reject), Session clocks + complete idempotency, UTC helpers,
Template Start/independence/save-as-template, last-weights scoping, Alembic
fresh-head + defensive downgrade, Pydantic 422 `details` exception, runtime FK.

**Frontend:** `npm test` → Vitest on `src/lib/*.test.js` (tracking, history, timers, language,
speech, voice, form validation) and on `src/offline/workouts.test.js` and
`workoutMerge.test.js` (local store, merge with the server).
`src/offline/workoutSync.integration.test.js` is skipped unless it is given a
test server (`docs/OFFLINE.md`). `npm run build` stays a gate.

**E2E:** `e2e/` is a Playwright suite at Galaxy S21 size, see `e2e/README.md`.

**CI:** `.github/workflows/ci.yml` runs backend pytest, frontend test and build, and the E2E
suite against a throwaway server and database; on `main` the `publish` job then stores the tested
build (§2.20). `e2e.yml` targets production, by hand only.

## 2.8 Known inconsistencies (verified)

1. ✅ **Resolved.** `api_contract.md` now lists the real endpoints. `POST /sets` and
   `PUT /sets/{id}` do not exist; do not reintroduce them.
2. **`PRD.md` lists "programs or templates" as a non-goal**, which directly contradicts the locked
   decision that Templates are a core entity (§4). The locked decisions win.
3. **`architecture.md` schema is stale**: it misses `order_index`, templates, tracking, synonyms,
   Session clocks, sync receipts and export tokens. Its banner says so; §3 is the schema to use.
4. ✅ **Resolved.** `docs/project-status.md` is a short, current summary and no longer uses the old
   frontend-era phase numbering. Use §8 numbering.
5. **`docs/decision-log.md` is empty (0 bytes)** despite being the designated place for decisions.
   This handoff document is currently the only durable record.
6. ✅ **Resolved by Phase 7.** The unwired `RestTimer.jsx` / `useRestTimer.js` were deleted. The
   current rest timer (§2.20) is a new implementation.
7. ✅ **Resolved by Phase 7.** Legacy `Button.jsx` / `Input.jsx` deleted.
8. ✅ **Resolved by Phase 7.** The `Workout.date` model default and `create_workout` both use
   `date.today()` (server-local).
9. ✅ **Resolved by Phase 7.** `created_at` defaults use `utc_now_naive`, not `datetime.utcnow()`.
10. **The ORM class is named `Set`** (`app/workouts/models.py`), which shadows the meaning of the
    Python builtin `set` in that module; `service.py` works around it by using `set[int]` annotations
    carefully. Be careful when importing.

## 2.9 Migrations — IMPLEMENTED (Phase 1, COMPLETED)

**Alembic 1.13.3 is installed, configured, and owns schema evolution.** This phase was
infrastructure only: no column was added, renamed, retyped, or dropped, and no domain behavior
changed.

### What exists

- `backend/alembic.ini` — `sqlalchemy.url` is **intentionally left blank**.
- `backend/alembic/env.py` — resolves the URL from `app.core.config.Settings.database_url` (the same
  `DATABASE_URL` / `.env` the application reads), so Alembic and the app can never point at
  different databases. `target_metadata = Base.metadata`, with **all three** model modules imported
  so autogenerate sees the complete schema. `render_as_batch` is enabled **only for SQLite** (needed
  for the Phase 3 type/nullability changes) and switches itself off for PostgreSQL. An
  `-x db_url=...` override exists for running migrations against throwaway databases.
- `backend/alembic/versions/f3f47238398b_baseline_existing_schema.py` — the baseline revision,
  `down_revision = None`.

### Baseline and stamping

- **Baseline revision: `f3f47238398b`** ("baseline existing schema").
- It was generated by autogenerating against an **empty scratch database**, because autogenerating
  against the populated `gym.db` would have produced an empty migration.
- Applying it to an empty database reproduces the §3 schema exactly. This was verified two
  independent ways across all 17 schema objects: a normalized textual DDL diff, and a structural
  diff of `pragma table_info` / `foreign_key_list` / `index_list` (columns, types, nullability,
  primary keys, both `ON DELETE CASCADE` FKs, the `ON DELETE RESTRICT` FK, all 13 indexes, and the
  unique flags on `ix_users_email` / `ix_exercises_name`).
- **`backend/gym.db` was preserved.** The existing populated database was **`stamp`ed** at the
  baseline, **not upgraded through it** — `alembic stamp head` only wrote the `alembic_version` row
  and executed no DDL. `alembic upgrade head` against it is now a verified no-op.
- A timestamped backup was taken first: `backend/gym.db.backup-20260830-225004` (73,728 bytes).
  `backend/.gitignore` now also ignores `*.db.backup-*`, because the pre-existing `*.db` rule did
  **not** cover it and these snapshots contain real user data.
- **`alembic current` and `alembic heads` were aligned** at `f3f47238398b (head)` at the end of this
  phase — a single head, no branches. (The head is now `da9c526717c0`; see §2.10.)

### Row counts after Phase 1 (unchanged)

| Table | Rows |
|---|---|
| `users` | **9** |
| `exercises` | **23** |
| `workouts` | **8** |
| `workout_exercises` | **17** |
| `sets` | **58** |

A row-level comparison against the pre-migration backup confirmed **every row is identical**. The
only change to the database file is the added `alembic_version` table (§3).

### How `create_all()` was retired

- **`Base.metadata.create_all()` has been removed from application startup** (`app/main.py`). The
  now-unused `Base, engine` import was dropped with it. The model-module imports remain, because
  they register the mappers the routers need.
- **`backend/start.bat` and the Docker `CMD` run `alembic upgrade head` before serving.** Both are
  no-ops when the database is already current; `start.bat` refuses to start the server if the
  migration fails. This preserves the previous "just works" behavior now that the app no longer
  creates tables itself.
- **`scripts/seed_db.py` requires an already-migrated schema.** It no longer calls `create_all()`;
  instead it checks that a table exists and exits with a "run `alembic upgrade head` first"
  instruction rather than a raw `OperationalError`. Phase 2 pointed that check at the *newest* table
  (`exercise_tracking`) so a database stalled at an older revision is caught too, not just an empty
  one.

### ⚠️ The baseline `downgrade()` is destructive

`downgrade()` on `f3f47238398b` **drops every table**, which against the real populated
`backend/gym.db` is total, unrecoverable data loss. It exists only so the revision is reversible on
throwaway databases. **Never run it against the real `gym.db`.** This is noted in the revision's own
docstring as well.

### Verified after Phase 1

`alembic current`/`heads`/`check`; row counts and row-level data vs. the backup; `pragma
foreign_key_check` still clean; FastAPI boots without `create_all`; `/api/health` returns the
envelope; `/api/exercises` and `/api/workouts` still return 401 unauthenticated; the API surface was
still exactly seven routes (Phase 2 later added three — §2.6); `start.bat` migrates then serves. A
full CRUD round trip
(register → login → `/auth/me` → exercises → create → nested detail → list → PUT → 404 path →
422 unknown `exercise_id` → delete) was run against a database built **purely by Alembic**, which
also proves the fresh-install path works without `create_all()`.

## 2.10 Exercise domain — IMPLEMENTED (Phase 2, COMPLETED)

**Migration revision: `da9c526717c0`** ("exercise domain foundation"),
`down_revision = "f3f47238398b"`. This is the first revision that changes the domain schema.
Behavioral summary is in §2.2; the resulting schema is in §3.

### Files

Created:

- `backend/app/exercises/normalization.py` — `clean_display_name`, `normalize_name`, `slugify_name`.
- `backend/alembic/versions/da9c526717c0_exercise_domain_foundation.py`.

Modified: `app/exercises/{models,schemas,service,routes}.py`,
`app/seed/{exercises_seed,seeder}.py`, `app/workouts/{service,schemas}.py`, `scripts/seed_db.py`,
and one line of `frontend/src/components/workouts/ExercisePicker.jsx` (see *Frontend guard* below).

### Migration of the existing 23 exercises

All 23 rows **kept their ids** and became global (`user_id = NULL`, `is_active = 1`), with
`name_normalized` and `slug` derived from the stored name by rules inlined in the migration (a frozen
copy of `normalization.py`, so the revision keeps producing the values it produced when written).

Primary tracking was **not inferred**. The migration carries an explicit `slug → metric` table and
raises rather than defaulting if a slug is missing from it. Every one of the 23 is a dynamic
resistance movement counted in repetitions except **`plank`, which is `duration`** (isometric hold).
None is distance-based, and none was ambiguous, so no stop condition was triggered. The same explicit
mapping lives in `app/seed/exercises_seed.py`.

`exercises` is rebuilt twice by `batch_alter_table`: once to add the nullable columns and relax
`muscle_group`, then — after the backfill — once more to tighten `name_normalized` / `is_active` to
NOT NULL and add the slug-scope CHECK, which can only hold once slugs exist. Both rebuilds copy `id`
explicitly, and `workout_exercises.exercise_id` plus its `ON DELETE RESTRICT` FK survived intact.

### SQLite specifics worth knowing

- **Uniqueness needs partial indexes, not plain UNIQUE.** SQLite treats NULLs as distinct, so
  `UNIQUE(user_id, name_normalized)` alone would let every global row collide freely. The scopes get
  one partial index each (§3), which is also exactly what allows a personal name to reuse a global
  one.
- **Verified on SQLAlchemy 2.0 / SQLite 3.45:** a `batch_alter_table` rebuild *does* reflect and
  re-emit both CHECK constraints and partial-index WHERE clauses, so a later migration inherits them
  for free. The flip side, found the hard way while testing `downgrade()`: a batch operation that
  drops `user_id` or `slug` must **drop `ck_exercises_slug_scope` first**, or the rebuild re-emits a
  constraint referencing columns that no longer exist.
- `downgrade()` **refuses to run while any personal exercise exists**, since it owns the column that
  makes them addressable and neither deleting nor promoting them is a migration's call to make
  silently. With globals only it restores the baseline schema exactly (verified).

### Seeder behavior

`run_seed` now identifies global exercises **by `slug`**, not by name, and returns a `SeedResult`
(`exercises` / `tracking` / `synonyms` inserted). It only ever *adds what is missing*: an existing
global's name, muscle group or primary tracking is treated as data a migration owns, not seed state
to overwrite. It reads only `user_id IS NULL` rows, so personal exercises are never touched or
promoted. A `_assert_catalog_consistent()` pre-check fails loudly on duplicate slugs, normalized
names or synonyms in the hand-edited catalog.

Observed: on a fresh Alembic-built database, `23 exercises / 23 tracking / 26 synonyms`; against the
already-migrated `gym.db`, `0 / 0 / 26` (the migration had already created tracking); every
subsequent run `0 / 0 / 0`.

### Frontend guard (the one allowed exception)

`ExercisePicker.jsx` searched with `ex.muscle_group.toLowerCase()`, which would throw as soon as a
personal exercise had no muscle group. Changed to `(ex.muscle_group || '').toLowerCase()` — one line.
**Nothing else in the frontend was touched**; real frontend adaptation is Phase 6.

### Verification performed

Data safety on the real `gym.db`, before and after seeding, against the pre-migration backup: row
counts (9 / 23 / 8 / 17 / 58); **byte-identical** `id` sets and full-row comparisons for `users`,
`workouts`, `workout_exercises`, `sets`, and the pre-existing `exercises` columns; all 23 global,
active, correctly normalized and slugged with no collisions; exactly one primary tracking row each;
`plank = duration` and every other primary `reps`; all 17 `workout_exercises` still joining;
`pragma foreign_key_check` and `pragma integrity_check` clean; `alembic current` = `heads` =
`da9c526717c0`; `alembic check` clean. The same suite passed first on a **copy** of `gym.db` before
the real run.

Behavioral checks (57 assertions at the service layer + 29 over HTTP, all on scratch databases):
globals visible; personal creation with name + primary tracking only; cross-user invisibility;
same-user duplicate normalized name rejected (`"My Press"` vs `"  my   press "` → 409); different
user may reuse it; personal name may overlap a global; personal synonym may overlap a global synonym;
all four resolver priority levels plus the ambiguity path (forced by inserting a duplicate synonym
directly, since the service prevents it); tracking editable before the first Set and rejected after;
archive hides the exercise, is idempotent, keeps the row, blocks new workouts, and leaves history
readable; another user's exercise not addable; seed idempotency; and full workout CRUD
(create/list/get/PUT/delete + cross-user 404). Also confirmed: `weight` is rejected as a tracking
type, a metric cannot be both primary and secondary, `DELETE /api/exercises/{id}` is a 405, and
editing a global is a 422.

## 2.11 Set & tracking — IMPLEMENTED (Phase 3, COMPLETED)

**Migration revision: `88e993067758`** ("set tracking domain"),
`down_revision = "da9c526717c0"`. This is the first revision that changes the `sets` table.
Behavioral summary is in §2.4; the resulting schema is in §3.

### Files

Created:

- `backend/alembic/versions/88e993067758_set_tracking_domain.py`.

Modified: `app/workouts/{models,schemas,service}.py`. **No frontend files.** No new HTTP routes.
The destructive `update_workout` PUT was left in place on purpose (Phase 5).

### Migration of the existing 58 sets

All 58 rows **kept their ids**, including the PUT-churn gaps (`min=1`, `max=98`). `reps` values
were copied unchanged and the column was then relaxed to nullable. `weight` was copied through an
explicit `ROUND(weight, 2)` into `weight_kg NUMERIC(6,2)` and then dropped. New metric columns
(`duration_seconds`, `distance_meters`, `rpe`, `rir`) are NULL. `set_type` was backfilled to
`working`.

No primary-metric CHECK was added: it cannot be expressed without a join to `exercise_tracking`,
and it would have rejected **set id 38** (plank on workout 5 / "Leg day"), which stored
`reps=200`, `weight=96` under the old schema. That row was **not** rewritten to invent a
duration. It remains readable; a fresh write of a plank Set without `duration_seconds` is a 422.

`downgrade()` refuses if any Set would lose data (null `reps`/`weight_kg`, any Phase-3-only
value, or a non-`working` `set_type`). Against a freshly migrated copy of the current `gym.db`
it restores the baseline `sets` table exactly (verified on a scratch copy).

### Wire compatibility

`SetIn` accepts `weight` as an alias for `weight_kg`. `SetOut` emits both fields (decimals
serialized as JSON numbers) so the current editor and detail page keep working until Phase 6.
RPE/RIR remain backend-only.

### Verification performed

Data safety on the real `gym.db`, rehearsed first on a full copy: row counts still
9 / 23 / 8 / 17 / 58; identical `sets.id` set; every historical `reps`/`order_index`/
`workout_exercise_id` unchanged; every `weight_kg` equals the old `weight`; extras NULL;
all `set_type = working`; set 38 untouched besides the rename; `pragma foreign_key_check` and
`integrity_check` clean; `alembic current` = `heads` = `88e993067758`; `alembic check` clean.
Indexes `ix_sets_id` and `ix_sets_workout_exercise_id` survived the rebuild.

Behavioral checks on a scratch copy of the migrated DB (21 assertions): app boots; no `/sets`
routes; PUT still present and still recreates child ids; workout 5 / set 38 readable with the
`weight` alias; create with the frontend `{reps, weight}` payload succeeds for a reps-primary
exercise; `weight_kg = 0` is stored as 0; plank without `duration_seconds` is rejected; plank
with `duration_seconds` plus optional RPE/RIR/`set_type=warmup` succeeds; RPE 7.2 is rejected
as an invalid increment.

## 2.12 Templates — IMPLEMENTED (Phase 4, COMPLETED)

**Migration revision: `68505223da63`** ("template domain"),
`down_revision = "88e993067758"`. Behavioral summary of the locked decisions is in
**§4.1 / §4.2**; the resulting schema is in §3.

### What exists

Dedicated module `backend/app/templates/` (`models / schemas / service / routes`).
**No `is_template` flag on Workout.** Template = reusable intent. Workout = performed Session.

- **`Template`:** `id`, nullable `user_id` (NULL = global), `name`, `name_normalized`,
  `created_at`. No slug, no archive, no actual performance, no weight target, no JSON metadata.
- **`TemplateExercise`:** catalog `exercise_id`, `order_index`, `target_sets` (> 0), and
  nullable min/max pairs for reps / duration_seconds / distance_meters. No Set rows, no
  `target_weight`, no RPE/RIR/`set_type` targets. Pair rule: both null, or both present with
  `min <= max` and both `> 0`.
- **Ownership.** Globals are visible to every authenticated user and immutable (PATCH/DELETE
  → 422). Personal templates are owner-only (cross-user → 404), fully editable, and deletable.
  There is no normal-user API to create a global template. Zero globals after migration is
  valid; none were seeded.
- **Name uniqueness.** Same normalization as exercises (trim / lowercase / collapse spaces).
  Partial unique indexes: personal names unique per user; global names unique among globals.
  A personal name may reuse a global one. Duplicates are **409 Conflict**, never auto-suffixed.
- **Start (`POST /api/templates/{id}/start`).** Creates a `Workout` for the caller:
  `name` from the template, `date = date.today()`, `source_template_id` set,
  `TemplateExercise.target_*` copied onto `WorkoutExercise.planned_*`, **zero Set rows**.
  Starting a global does **not** create a personal template. Session snapshot is independent:
  later Template edits/deletes never rewrite `planned_*`, order, name, or Sets. Template
  deletion clears `source_template_id` in the service layer (PRAGMA foreign_keys is still off,
  so `ON DELETE SET NULL` is not relied on).
- **Personalize (`POST /api/templates/{id}/personalize`).** Global only (personal → 422).
  Deep-copies name (overridable), exercise ids, order, and all targets into a new personal
  template. Does not start a Session and does not mutate the source.
- **Save Session as Template (`POST /api/workouts/{id}/save-as-template`).** Derives a
  personal template from **recorded Sets only**, never from `planned_*`. An exercise is
  included only when it has at least one Set with `reps` / `duration_seconds` /
  `distance_meters` non-null. All `set_type`s count. Archived personal exercises are omitted.
  `target_sets` = recorded count; each metric is exact MIN/MAX of non-null values (equal when
  min == max). Weight / RPE / RIR / `set_type` are never stored. Name defaults to
  `Workout.name`. No eligible exercises → 422. Historical plank set 38 (workout 5) derives
  `target_reps 200–200` and NULL duration — old reps are not reinterpreted as duration.
- **Archive integration.** `archive_personal_exercise` now deletes `TemplateExercise` rows
  that reference that exercise on the **owner's personal templates only**. Sessions, Sets,
  and global templates are untouched. Empty personal templates after cleanup are allowed.
- **`has_recorded_sets`** still joins `Set ← WorkoutExercise` only. Template mentions do
  not freeze tracking.

### Files

Created: `backend/app/templates/{__init__,models,schemas,service,routes}.py`,
`backend/alembic/versions/68505223da63_template_domain.py`.

Modified: `app/workouts/{models,schemas,service,routes}.py`,
`app/exercises/service.py` (archive cleanup), `app/auth/models.py` (`User.templates`),
`app/main.py`, `alembic/env.py`, `scripts/seed_db.py`. **No frontend files.**

### Verification performed

Data safety on the real `gym.db`, rehearsed first on a full copy (including a
downgrade/re-upgrade round trip that is reversible while templates/snapshots are empty):
row counts still 9 / 23 / 8 / 17 / 58 plus `templates = 0` / `template_exercises = 0`;
identical workout / workout_exercise / set id sets; every historical `source_template_id`
and `planned_*` NULL; set 38 untouched; `pragma foreign_key_check` and `integrity_check`
clean; `alembic current` = `heads` = `68505223da63`; `alembic check` clean.

Behavioral checks on a scratch copy (47 assertions): empty and populated personal
templates; selectable-exercise rules; normalized duplicate rejected; cross-user name reuse;
personal name may match a global; global immutable; personalize deep-copy / no source
mutation / personal rejected; Start global and personal with provenance, planned snapshot,
and zero Sets, without creating a personal copy; Template edit after Start leaves the
Session snapshot intact; Template delete nulls provenance and keeps `planned_*`; Session
PUT never writes back to the Template and preserves `planned_*` when those fields are
omitted; archive strips the owner's personal templates only; save-as-template derivation
(including plank 200–200 / no duration / no weight); no `/sets` routes; no `started_at` /
`ended_at`. Live `gym.db` received **no** test templates.

## 2.13 Session lifecycle and granular APIs — IMPLEMENTED (Phase 5, COMPLETED)

**Migration revision: `0153e917bf85`** ("session lifecycle"),
`down_revision = "68505223da63"`. Locked decisions are in **§4.6 / §4.7**.

### What exists

- **`workouts.started_at`** NOT NULL. SQLite `DateTime(timezone=True)` strips
  tzinfo on read; `app.core.utc.UtcDateTime` re-attaches UTC so ORM/API values
  are always aware. Writes use `utc_now()` or `date_midnight_utc`. Historical 8
  rows were backfilled to UTC midnight of their stored `date` (unknown-time
  sentinel). Workout 9 keeps `date=2026-07-02`; `created_at` (2026-07-03 07:00:55)
  was **not** copied. Retrospective `POST /workouts` with Sets uses the same
  sentinel on `payload.date`. Zero elapsed time on sentinel rows means
  "historical time unknown", not a measured zero-minute workout.
- **`workouts.ended_at`** nullable. NULL = active. Historical and retrospective
  creates have `ended_at = started_at`. Template Start and empty creates stay
  active.
- **`date` and `created_at` are unchanged.** `date` stays the user-facing training
  day and is independently editable. Changing `date` does not rewrite clocks.
- **No status enum. No table rename.** `Workout` remains the Session entity.
- **PUT is non-destructive.** Matched WorkoutExercise / Set rows keep their ids.
  `delete-orphan` only removes children that left the reconciled collection.
- **Granular WorkoutExercise APIs:** `POST /workouts/{id}/exercises`,
  `DELETE /workout-exercises/{id}`, `POST /workouts/{id}/exercises/reorder`.
  Add creates zero Sets and NULL `planned_*`. Archived exercises cannot be newly
  attached; historical references stay readable/editable.
- **Granular Set APIs:** locked paths only (see §2.4). Reorder included so
  order changes never rewrite ids.
- **`PATCH /workouts/{id}`** scalars only. **`POST /workouts/{id}/complete`**
  is the only post-create writer of `ended_at` (idempotent).
- **Template Start** sets `started_at=now(UTC)`, `ended_at=NULL` (active).
- **`order_index`** is compacted to `0..N` after insert/delete/reorder.
- **`weight` alias** remains on Set I/O until Phase 6.
- **PRAGMA foreign_keys** left off.
- **Narrow frontend ID plumbing** (allowed Phase 5 exception, not Phase 6):
  editor state keeps `workout_exercise_id` / `set_id` (RHF's own `id` is not
  reused) and PUT sends them as `id`. New client-side rows have no id.

### Files

Created: `backend/alembic/versions/0153e917bf85_session_lifecycle.py`,
`backend/app/core/utc.py`.

Modified: `app/workouts/{models,schemas,service,routes}.py`,
`app/templates/service.py` (Start clocks only),
`frontend/src/pages/WorkoutEditorPage.jsx`,
`frontend/src/components/workouts/WorkoutForm.jsx`,
`frontend/src/lib/validators.js` (optional ids only).

### Verification performed

Data safety on the real `gym.db`, rehearsed first on a full copy (including a
downgrade/re-upgrade that is reversible while every `started_at` is the
date-midnight sentinel and no Session is active). `downgrade()` refuses if any
`ended_at IS NULL`, if `started_at` is not the date-midnight sentinel, or if
`ended_at` differs from that sentinel.

Row counts still 9 / 23 / 8 / 17 / 58 plus templates 0 / 0; identical workout /
workout_exercise / set id sets; workout 9 `started_at` is 2026-07-02T00:00:00Z;
set 38 untouched; planned_* and provenance still NULL; `pragma foreign_key_check`
and `integrity_check` clean; `alembic current` = `heads` = `0153e917bf85`;
`alembic check` clean.

Behavioral checks on a scratch copy: ID-bearing and unambiguous ID-less PUT keep
child ids; ambiguous ID-less PUT rejects; retrospective POST uses the date
sentinel; empty POST is active; PATCH name does not touch `ended_at`; complete
is idempotent; add/reorder/delete WE and Set keep sibling ids; primary tracking
on new Sets; PATCH merges persisted primary; set 38 readable and weight-PATCH
grandfathered; nulling its primary rejected; cross-user child writes 404; Start
is active with snapshot; `planned_*` / provenance survive PUT; UTC-aware
round-trip after SQLite. Live `gym.db` received **no** test Sessions.

## 2.14 Frontend adaptation — IMPLEMENTED (Phase 6, COMPLETED)

No migration in this phase: head stayed `0153e917bf85`.

- **Additive reads:** `ExerciseRefOut` now includes `primary_tracking_type`,
  `secondary_tracking_types`, and `is_active` (Session/Template detail loads
  `exercise.tracking`). `GET /api/exercises/last-weights?ids=&exclude_workout_id=`
  returns the caller's latest non-null `weight_kg` per exercise (0 counts).
- **`weight` alias retired** from `SetIn` / `SetPatch` / `SetOut`.
- **Frontend:** Templates tab (replaces unused Profile slot); Start Template
  opens an independent Session editor; planned_* becomes client draft rows;
  drafts never POST until the primary metric is present; live editor uses
  PATCH + granular WE/Set APIs; Finish calls `/complete` only; personal
  exercise create lives in the picker. No RPE/RIR/`set_type` UI. No AI/voice.
- **PUT** remains as a **backend** unused compatibility fallback. The frontend
  `updateWorkout` wrapper was removed in Phase 7.

## 2.15 Stabilization & Tests — IMPLEMENTED (Phase 7, COMPLETED)

No migration in this phase: head stayed `0153e917bf85`.

- **Backend tests** in `backend/tests/` (temp SQLite + Alembic + seeder).
- **Frontend tests** in `frontend/src/lib/tracking.test.js` (Vitest).
- **CI** `.github/workflows/ci.yml`: pytest + `npm test` + `npm run build`.
- **Runtime `PRAGMA foreign_keys=ON`** via `make_engine` / connect listener.
  Alembic `env.py` is unchanged (FK off for batch rebuilds).
- **Pydantic 422** keeps extra `details` as an intentional envelope exception.
- Small UI hardening: Finish blocked on empty name; `workouts ?? []`; archived
  exercise label; dead RestTimer/Button/Input removed.
- `datetime.utcnow()` model defaults replaced with `utc_now_naive` /
  `date.today()` (no schema/data migration).
- Live `gym.db` was not mutated by fixtures. Workout 10 and set 38 untouched.

## 2.16 AI Readiness — IMPLEMENTED (Phase 8, COMPLETED)

No migration in this phase: head stayed `0153e917bf85`. No frontend. No LLM, voice, STT, or
provider SDK. Live `gym.db` was not written.

### Exercise resolve HTTP

`POST /api/exercises/resolve` (authenticated). Body: `{ "query": str, "locale"?: str }`.
Empty/whitespace query is 422. Outcomes are **HTTP 200** inside the standard envelope:

| `data.status` | `exercise` | `candidates` |
|---|---|---|
| `resolved` | `ExerciseOut` | `[]` |
| `ambiguous` | `null` | unique visible `ExerciseOut`s |
| `not_found` | `null` | `[]` |

Also returns `query`, `normalized`, `locale`, and `level`
(`personal_name` / `personal_synonym` / `global_name` / `global_synonym` / `null`).
Does not expose `user_id` or `name_normalized`. Another user's personal row never
appears as a hit or candidate (that is `not_found`, not a 404).

**Exact match only.** `"press"` does not resolve to Bench Press. Normalization is
still trim + lowercase + collapse whitespace. Priority is unchanged. Same-level
ambiguity is multiple *distinct* Exercises, not multiple synonym rows for one
Exercise.

**Locale:** omitted → synonym levels search all locales (previous behavior).
Provided → synonym levels filter `ExerciseSynonym.locale`; exact **name** matches
stay locale-independent.

The shared SQLAlchemy query used by synonym lookup is built fresh each level.
`Query.join()` mutates in place; reusing one query would leak the synonym join
into later name levels.

### Template resolve

`resolve_template` + `POST /api/templates/resolve` (declared before `/{template_id}`).
Exact normalized name only. Optional `scope`: `any` (default) / `personal` / `global`.
`any` is personal exact, then global exact — personal `"Push"` wins over global
`"Push"`. Same-level multiples → `ambiguous`. HTTP 200 for all three statuses.
`TemplateSummary` only.

### Active Sessions

`GET /api/workouts/active` (declared before `/{workout_id}`). Always a list of
`WorkoutSummary` for `ended_at IS NULL` owned by the caller. 0 / 1 / many are all
valid. The HTTP layer never auto-selects. Completed and foreign Sessions are absent.
`GET /api/workouts/{id}` remains the canonical detailed context read.

### Internal commands (`app/commands/`)

Vendor-neutral Pydantic commands + `execute_command(db, user_id, command)`.
`user_id` is never a command field. The executor calls existing services only
(no raw ORM writes, no FastAPI, no AI-specific write routes).

| Command | Behavior |
|---|---|
| `CreateSessionCommand` | `create_workout` with no Sets (active) |
| `AddExerciseCommand` | resolve Exercise → `add_workout_exercise` |
| `RecordSetCommand` | unique WE target → `add_set` (primary tracking stays in the Set service) |
| `FinishSessionCommand` | `complete_workout`; omitted id uses 0/1/many active semantics |
| `StartTemplateCommand` | id or exact query → `start_template` (snapshot, zero Sets) |

Internal result: `executed` / `needs_clarification` / `error` with `reason`,
`message`, `data`, `candidates`. Not the global HTTP envelope. Ambiguity never
guesses (latest Session, last Exercise, etc.).

### Tests

New: `test_exercise_resolve.py`, `test_template_resolve.py`,
`test_active_sessions.py`, `test_commands.py`. Isolated temp SQLite only.

## 2.17 Voice Assistant — IMPLEMENTED (Phase 9, COMPLETED)

No migration in this phase: head stayed `0153e917bf85`. No assistant tables, no transcript
storage, no conversation memory. Live `gym.db` is not written by tests.

### Pipeline

```
voice / typed text
  → Web Speech API (browser) or typed fallback
  → POST /api/assistant/interpret  (auth, no write)
  → built-in rules (§2.19), then OpenAI Responses Structured Outputs if a key is set
  → Pydantic ProviderInterpretation
  → Phase 8 command models + read-only resolvers
  → preview / clarification / confirmation
  → POST /api/assistant/execute
  → execute_command → existing services
```

The assistant never accesses the DB for writes, never invents Exercise /
Template ids, and never bypasses ownership or ambiguity.

### Speech

Primary STT is the browser Web Speech API (`SpeechRecognition` /
`webkitSpeechRecognition`), `continuous = false`, final transcript only.
Languages: `it-IT` and `en-US` (localStorage `gym.assistantLocale`; Italian
default unless the browser language is English). This is the **voice** language;
the app language is separate (localStorage `gym.language`, English default,
`frontend/src/lib/i18n.js` + `it.js`). Both are in the Settings sheet of the header.

The assistant sheet **always** has a typed input. Missing API, denied mic,
or LAN HTTP (no secure context) → type-only mode. Manual editor controls
stay usable.

**Galaxy S21 microphone testing requires a trusted HTTPS origin** (production
deploy or a locally trusted cert). The existing Vite LAN `http://<ip>:5173`
setup is enough for typed assistant + manual entry. A self-signed Vite HTTPS
plugin was **not** added — it would not be trusted on the phone. Real mic
acceptance is still a **manual** checklist (§2.17 below); it has not been
run in this implementation session.

### Provider

`AssistantProvider.interpret(text, context)`. The default is `HybridProvider`: the rules
of §2.19 first, then `OpenAIResponsesProvider` via **httpx** (no LangChain).

| Setting | Env | Default |
|---|---|---|
| API key | `OPENAI_API_KEY` | empty → rules only, unrecognized text gives `unknown` |
| Model | `ASSISTANT_MODEL` | `gpt-4o-mini` |
| Base URL | `OPENAI_BASE_URL` | `https://api.openai.com/v1` |
| Timeout | `ASSISTANT_TIMEOUT_SECONDS` | 20 |
| Max commands | `ASSISTANT_MAX_COMMANDS` | 8 |
| Interpret rate | `ASSISTANT_RATE_LIMIT_PER_MINUTE` | 20 (in-process, per user) |

Keys never go to the frontend (`VITE_*` unused). Responses use
`text.format.type = json_schema` + `strict = true`. Schema is derived from
`ProviderInterpretation` (`app/assistant/schema.py`). One retry on malformed
structured output only. Provider errors return controlled messages; raw
bodies/headers/keys are not logged or returned.

### HTTP

`POST /api/assistant/interpret` — `{ text, workout_id?, focus_workout_exercise_id?, locale? }`.
Read-only. Builds request-scoped context (Session WEs + last persisted Set,
catalog **names/synonyms**, template names). Preflights `resolve_exercise` /
`resolve_template` / 0-1-many actives. Statuses:
`ready | needs_clarification | unknown | unavailable | error`.

`POST /api/assistant/execute` — `{ commands: [...] }` Phase 8-compatible
payloads. No LLM. Revalidates Pydantic, calls `execute_command` in order.
Stops on first error/clarification. After `AddExercise`, following
`RecordSet`s that target the same new exercise bind to the returned WE id.

### Confirmation / incremental / compound

- Immediate after submit: `AddExercise`, `RecordSet`.
- Confirm: `CreateSession`, `StartTemplate`, `FinishSession`.
- The assistant endpoints have no delete/remove command. Voice mode removes Sets and exercises
  with the editor's own handlers (§2.19).
- Compound = capped ordered Phase 8 list (default max 8).
- Incremental (`same weight`, `+5 kg`) uses the last **persisted** Set on the
  focused or uniquely identified WE. NULL weight is not 0.
- When the exercise is not clear, the answer has `reason: "workout_exercise"`. For incremental
  phrases it has no commands, so the sheet sends the text again with the chosen WE as focus.

### Frontend

`VoiceAssistantSheet` (existing `Modal`). Primary mic on
`/workouts/:id/edit`; optional per-exercise focus mic; secondary mic on Home.
Not in BottomNav. Create/Start navigates to `/workouts/{id}/edit`. Finish
follows the existing editor path to Session detail.

### Tests

`backend/tests/test_assistant.py` mocks provider HTTP (`httpx.MockTransport`).
Never calls live OpenAI. Rules: `test_assistant_rules.py`. Frontend: `speech.test.js`,
`assistant.test.js`.

### Manual Galaxy S21 checklist (pending unless run on-device)

1. Trusted HTTPS origin
2. Open active Session editor
3. Allow microphone
4. Say "aggiungi panca piana" → Exercise added
5. Say a valid Set command → Set persisted
6. "stesso peso" copies last persisted weight
7. Finish → confirmation → Completed
8. Deny mic → typed assistant still works
9. Manual Add exercise / Set / Finish still work

---

## 2.18 Offline workouts — see `docs/OFFLINE.md`

The offline-first PWA from `feat/offline-workouts` is the one in use (IndexedDB workout store,
`/workouts/sync` with sync receipts migration `49c73a76d1a4`, `SyncStatus`, generated service worker).
Every editor write (`src/api/workouts.js`, `src/api/sets.js`) changes the IndexedDB copy, which
`src/offline/workoutSync.js` sends as one full snapshot to `/workouts/sync`
(`app/workouts/sync.py`). Request rules and conflicts are in `api_contract.md`.

- **Slow or dead connection:** requests time out after 8 s, but only 3 s (`QUICK_TIMEOUT` in
  `axiosClient.js`) when the phone already has a copy to show. Opening a template to view or edit it
  keeps 8 s, so an edit does not start from an old version.
- **Deleted elsewhere:** a workout missing from the last server list stays stored, but `localHistory()`
  leaves it out, so it does not count for last session, suggested weight or records.
- **Clock moved back:** `completeWorkout` never sets `ended_at` before `started_at`, which the server
  would refuse.
- **Merge instead of a false conflict:** each local row keeps `base`, the last server copy it read. On a 409
  `replayWorkouts` reads the workout again and `mergeRemote` (`workoutStore.js`) compares it with `base`. If the
  server only gained Sets or exercises (typically a Set by voice, then no signal), they go before the ones
  added on the phone and the workout syncs again; the open editor adds the rows (`addMissingRows` in
  `lib/tracking.js`) without touching what is being typed. Any other difference (values, name, date, plan,
  deletions, finish) still asks the user. No duplicate detection: a Set said and then typed again stays twice.

An earlier, simpler offline patch (localStorage write queue, hand-written `public/sw.js`,
`OfflineBanner`) was briefly on `main` and was **dropped** in the merge in favour of this one.

---

## 2.19 Hands-free voice mode — IMPLEMENTED (online only; device test pending)

Goal: log a whole Session by voice without touching the phone. Built on the §2.17 pipeline.
User guide, in Italian: `docs/VOCE.md`. Update it when phrases, replies or limits change.

- **UI:** `VoiceWorkoutPanel` ("Modalità vocale") on the active Session editor. Disabled offline
  (manual entry + offline store keep working) and while the workout has no server id / is unsynced
  (`remoteWorkoutContext`). Header / per-exercise / Home mics are also disabled offline.
- **Offline store integration:** voice writes go straight to the server with *server* ids
  (`/assistant/execute`; undo = `DELETE /sets/{id}`, `DELETE /workout-exercises/{id}`), after
  `syncPendingWorkouts()` so local edits are pushed first; the editor then re-reads the workout
  (`getLocalWorkout` with `wait: true` refreshes the local copy when it is not dirty, with the full 8 s
  so it does not show old data). Assistant calls use a 30 s timeout
  (axiosClient default is 8 s; the provider may take 20 s).
- **Hook:** `useVoiceWorkout` = `createContinuousListener` (`lib/speech.js`: `continuous=true`, restarted
  on every `end`, paused while TTS speaks and while the tab is hidden, stops on mic-denied / `network` /
  5 instant restarts) + `lib/tts.js` (SpeechSynthesis, safety timeout) + `lib/wakeLock.js` (screen lock,
  re-acquired on visible). Auto-off after 10 min without commands. Going offline → spoken notice + off.
- **Controller:** `lib/voiceSession.js` (pure, tested). Routing: pending finish countdown → pending
  clarification ("uno/due/tre") → local commands (`lib/voiceCommands.js`, no LLM: *fine serie, annulla,
  sì/no, fine allenamento, stop voce*) → keyword gate (digits, number words, gym words, Session
  exercise names; chatter is dropped without calling `/interpret`) → `/assistant/interpret`.
- **Local actions:** before the keyword gate, `lib/voiceActions.js` turns a sentence into an action
  (correct / remove a set, remove / move an exercise, rest and round timers, questions) and
  `lib/voiceEditor.js` runs it on the editor blocks with the same handlers as the buttons, so it syncs
  like a manual edit. "fine serie" with no spoken plan logs the next planned set of the scheda.
  Unknown exercise: `/interpret` answers `exercise_not_found` + name, and the session offers to create it.
- **Home:** `lib/voiceHome.js` starts a workout / scheda or resumes the open one; the editor goes on
  listening (`location.state.voice`).
- **Plan:** 2+ `record_set` for the same exercise (e.g. "panca piana 3 serie da 10 a 60 kg") → any
  `add_exercise` runs now, sets become a client-side plan; each "fine serie" executes the next one.
  One set → executed immediately. "fine serie" with no plan → "altra serie" with focus on the last WE.
- **Undo:** last action only — deletes the Sets / WE it created (server DELETE endpoints) and restores
  the previous plan. Finish cannot be undone server-side, so "fine allenamento" runs after a spoken
  warning + 5 s countdown ("annulla"/"no" cancels, "sì" finishes now).
- **Set without an exercise name** ("10 a 60", "altra serie", "stesso peso"): with several exercises
  `/interpret` answers `workout_exercise`. The controller then asks again with the exercise being done as
  focus (`currentName()` in `voiceEditor.js`: the last one logged or added) and says its name, so a wrong
  one can be undone. It asks "Quale?" only when nothing was done yet or that exercise appears twice.
- **Exercise ambiguity:** interpret clarification returns only the blocked command, so the controller
  interprets the whole phrase again to keep multi-set phrases intact: `"<utterance> (<chosen name>)"` for
  a catalog exercise, the same text with the chosen WE as focus for one already in the workout.
- **Backend:** provider instructions (`provider.py`): "N serie da R a W kg" → N `record_set`;
  `add_exercise` first only if the exercise is not already on the Session. Tests in `test_assistant.py`.
- **Rule-based interpreter** (`app/assistant/rules.py`, `HybridProvider` = default `get_provider()`):
  common IT/EN gym phrases are parsed locally (no OpenAI call, no key needed): multi-set, single set,
  weight first ("panca 60 chili 3 serie da 10"), reps-only, duration, distance, "altra serie", "stesso peso",
  "± N kg", "aggiungi X" also with its sets, "a corpo libero" / "senza peso",
  "fine allenamento". Italian numbers in words up to 999, "cento e dieci" (110) included; "62 e 5" is 62.5
  only when the number ends in 2 or 7. A number alone ("trazioni 8") is the reps only for the exercises in
  `_BODYWEIGHT`, up to 100; "panca 8" stays unknown. At most 7 sets per phrase (`MAX_SETS_PER_PHRASE`).
  Italian names map to catalog names via `ALIASES` (only if present in the user's catalog). Anything
  unsure → `None` → LLM if `OPENAI_API_KEY` is set, else `unknown` ("Comando non riconosciuto").
  Never emits deletes or ids. Tests: `tests/test_assistant_rules.py`.
- **Editor fix:** assistant/voice writes now rebuild the editor blocks (`refreshWorkout`); before,
  `setData` alone did not refresh them because blocks are only rebuilt on id change.
- **Browser limits (not fixable in a web app):** power button / screen off / app switch stops the mic;
  Android may play a system beep on every recognizer restart; Chrome required (Samsung Internet
  support is poor); mic routing with Bluetooth headsets is not controllable; noise lowers accuracy.

### Manual Galaxy S21 checklist (pending)

1. Chrome PWA from the HTTPS deploy, active Session editor → "Modalità vocale" → hears "Modalità vocale attiva"
2. Screen stays on for > the system timeout while voice mode is on
3. "panca piana 3 serie da 10 a 60 kg" → exercise added, plan 0/3, nothing logged yet
4. "fine serie" ×3 → 3 Sets appear in the editor, spoken "Serie n di 3"
5. "annulla" → last Set removed, plan back to 2/3
6. Nearby chatter is shown as "Ignorato" and does not create Sets
7. "fine allenamento" → warning; "annulla" keeps it open; again + wait 5 s → Session completed
8. Airplane mode during voice mode → spoken notice, button disabled, manual entry still works
9. Check whether restart beeps are tolerable during a full workout; battery drain over ~1 h

---

## 2.20 Later follow-up — IMPLEMENTED

- **Rest timer** (`lib/restTimer.js`, `useRestTimer`, `RestTimerBar`): starts after a new Set, 90 s by
  default, "off" allowed. Length and running countdown live in localStorage, so a reload keeps them.
  An exercise can have its own rest, also kept on the phone only.
- **Weight buttons**: − and + correct a logged Set, or prepare the next ones without logging them.
  A weight far from the last workout shows a warning and is saved anyway.
- **Round timer** (`lib/rounds.js`, `useRoundTimer`, `RoundTimer`): for exercises measured in time.
  10 s of preparation, then rounds and pauses; each finished round is logged as a Set.
  Defaults: Boxing 3 × 3 min, Stretching 2 × 30 s, other 3 × 1 min. The choice is saved per group.
- **History** (`lib/history.js`): last session, volume and personal records, computed on the phone
  from the local workouts, so it works offline. Warm-up Sets never count.
- **Exercise order**: moved in the editor, saved locally and synced.
- **Language**: `lib/i18n.js` + `lib/it.js`. The English text is the key; a missing translation
  falls back to English. Predefined exercise names are translated in `lib/exerciseNames.js`.
- **Training export** (`app/export/`, `ExportTokenSection` in Settings): `GET /export/workouts` gives a report
  the workouts without the account. Its token (`gte_...`) is separate from the JWT, and neither opens the
  other's endpoints. One per user, no expiry; only its SHA-256 is stored, so it is shown once. Creating a new
  one or revoking it stops the old one. Answer and limits are in `api_contract.md`.
- **Deploy**: `backend/site_entry.py` serves the API and the built frontend. On the server,
  `scripts/auto-deploy.sh` publishes a new `main` commit only when the `backend`, `frontend`, `e2e`
  and `publish` checks are green, after a database snapshot, and rolls back if the deploy fails.
  The frontend is built by GitHub, never on the server, where npm was killed for lack of memory: the
  `publish` job adds the files tested by `e2e` to the `site-build` branch (one commit per version,
  `scripts/publish-build.sh`) and `deploy.sh` downloads them. The previous build stays in
  `frontend/dist-old` for the rollback.
  `scripts/deploy.ps1` starts a deploy by hand from the PC.

---

# 3. CURRENT DATABASE SCHEMA

This is the schema of `backend/gym.db`, dumped from `sqlite_master` on 2026-09-06 at revision
`0153e917bf85`, plus `workout_sync_receipts` and `export_tokens`, added later by `49c73a76d1a4`
and `c4e8b7a15d20` (the current head). `a7c1d52e9b34`, between them, only inserts catalog rows.
`users` is still what `create_all()` produced and the baseline
reproduces; **`exercises` was widened and two tables were added by Phase 2** (§2.10);
**`sets` was rebuilt by Phase 3** (§2.11); **Phase 4 added `templates` / `template_exercises`,
`workouts.source_template_id`, and `workout_exercises.planned_*`**; **Phase 5 added
`workouts.started_at` and `workouts.ended_at`**. `alembic_version` is listed
at the end.

Formatting note: SQLite quotes the table name (`CREATE TABLE "exercises"`) after a
`batch_alter_table` rebuild. That is cosmetic.

```sql
CREATE TABLE users (
    id              INTEGER NOT NULL,
    email           VARCHAR(255) NOT NULL,
    hashed_password VARCHAR(255) NOT NULL,
    created_at      DATETIME NOT NULL,
    PRIMARY KEY (id)
);
CREATE UNIQUE INDEX ix_users_email ON users (email);
CREATE INDEX ix_users_id ON users (id);

CREATE TABLE "exercises" (
    id              INTEGER NOT NULL,
    name            VARCHAR(120) NOT NULL,
    muscle_group    VARCHAR(60),              -- nullable since Phase 2
    created_at      DATETIME NOT NULL,
    user_id         INTEGER,                  -- NULL = global, else the owner
    name_normalized VARCHAR(120) NOT NULL,
    slug            VARCHAR(140),             -- required for globals, NULL for personal
    is_active       BOOLEAN NOT NULL,         -- soft archive flag
    PRIMARY KEY (id),
    CONSTRAINT fk_exercises_user_id_users
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT ck_exercises_slug_scope CHECK (
        (user_id IS NULL AND slug IS NOT NULL) OR (user_id IS NOT NULL AND slug IS NULL)
    )
);
CREATE INDEX ix_exercises_id ON exercises (id);
CREATE INDEX ix_exercises_muscle_group ON exercises (muscle_group);
CREATE INDEX ix_exercises_name ON exercises (name);              -- no longer UNIQUE
CREATE INDEX ix_exercises_name_normalized ON exercises (name_normalized);
CREATE INDEX ix_exercises_user_id ON exercises (user_id);
-- Partial unique indexes: see §2.10 for why plain UNIQUE cannot express this on SQLite.
CREATE UNIQUE INDEX uq_exercises_global_name_normalized
    ON exercises (name_normalized) WHERE user_id IS NULL;
CREATE UNIQUE INDEX uq_exercises_global_slug
    ON exercises (slug) WHERE user_id IS NULL;
CREATE UNIQUE INDEX uq_exercises_personal_name_normalized
    ON exercises (user_id, name_normalized) WHERE user_id IS NOT NULL;

CREATE TABLE exercise_tracking (
    id            INTEGER NOT NULL,
    exercise_id   INTEGER NOT NULL,
    tracking_type VARCHAR(16) NOT NULL,
    is_primary    BOOLEAN NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT ck_exercise_tracking_type
        CHECK (tracking_type IN ('reps', 'duration', 'distance')),
    FOREIGN KEY (exercise_id) REFERENCES exercises (id) ON DELETE CASCADE,
    CONSTRAINT uq_exercise_tracking_type UNIQUE (exercise_id, tracking_type)
);
CREATE INDEX ix_exercise_tracking_exercise_id ON exercise_tracking (exercise_id);
CREATE INDEX ix_exercise_tracking_id ON exercise_tracking (id);
-- "At most one primary per exercise". "At least one" has no declarative form in
-- SQLite and is enforced by the service layer + the Phase 2 backfill.
CREATE UNIQUE INDEX uq_exercise_tracking_primary
    ON exercise_tracking (exercise_id) WHERE is_primary = 1;

CREATE TABLE exercise_synonyms (
    id                 INTEGER NOT NULL,
    exercise_id        INTEGER NOT NULL,
    synonym            VARCHAR(120) NOT NULL,
    synonym_normalized VARCHAR(120) NOT NULL,
    locale             VARCHAR(10) NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY (exercise_id) REFERENCES exercises (id) ON DELETE CASCADE,
    CONSTRAINT uq_exercise_synonyms_scope
        UNIQUE (exercise_id, locale, synonym_normalized)
);
CREATE INDEX ix_exercise_synonyms_exercise_id ON exercise_synonyms (exercise_id);
CREATE INDEX ix_exercise_synonyms_id ON exercise_synonyms (id);
CREATE INDEX ix_exercise_synonyms_synonym_normalized
    ON exercise_synonyms (synonym_normalized);

CREATE TABLE "workouts" (
    id                 INTEGER NOT NULL,
    user_id            INTEGER NOT NULL,
    name               VARCHAR(120) NOT NULL,
    date               DATE NOT NULL,
    created_at         DATETIME NOT NULL,
    started_at         DATETIME NOT NULL,    -- timezone-aware UTC; historical = date 00:00Z
    ended_at           DATETIME,             -- NULL = active; non-NULL = completed
    source_template_id INTEGER,              -- provenance only; NULL for ad-hoc
    PRIMARY KEY (id),
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_workouts_source_template_id_templates
        FOREIGN KEY (source_template_id) REFERENCES templates (id) ON DELETE SET NULL
);
CREATE INDEX ix_workouts_user_id ON workouts (user_id);
CREATE INDEX ix_workouts_id ON workouts (id);
CREATE INDEX ix_workouts_source_template_id ON workouts (source_template_id);

CREATE TABLE templates (
    id              INTEGER NOT NULL,
    user_id         INTEGER,                  -- NULL = global, else the owner
    name            VARCHAR(120) NOT NULL,
    name_normalized VARCHAR(120) NOT NULL,
    created_at      DATETIME NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_templates_user_id_users
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX ix_templates_id ON templates (id);
CREATE INDEX ix_templates_user_id ON templates (user_id);
CREATE INDEX ix_templates_name_normalized ON templates (name_normalized);
CREATE UNIQUE INDEX uq_templates_global_name_normalized
    ON templates (name_normalized) WHERE user_id IS NULL;
CREATE UNIQUE INDEX uq_templates_personal_name_normalized
    ON templates (user_id, name_normalized) WHERE user_id IS NOT NULL;

CREATE TABLE template_exercises (
    id                           INTEGER NOT NULL,
    template_id                  INTEGER NOT NULL,
    exercise_id                  INTEGER NOT NULL,
    order_index                  INTEGER NOT NULL,
    target_sets                  INTEGER NOT NULL,
    target_reps_min              INTEGER,
    target_reps_max              INTEGER,
    target_duration_seconds_min  INTEGER,
    target_duration_seconds_max  INTEGER,
    target_distance_meters_min   INTEGER,
    target_distance_meters_max   INTEGER,
    PRIMARY KEY (id),
    CONSTRAINT ck_template_exercises_target_sets_positive CHECK (target_sets > 0),
    CONSTRAINT ck_template_exercises_reps_pair CHECK (
        (target_reps_min IS NULL AND target_reps_max IS NULL) OR (
            target_reps_min IS NOT NULL AND target_reps_max IS NOT NULL
            AND target_reps_min > 0 AND target_reps_max > 0
            AND target_reps_min <= target_reps_max
        )
    ),
    CONSTRAINT ck_template_exercises_duration_pair CHECK (
        (target_duration_seconds_min IS NULL AND target_duration_seconds_max IS NULL) OR (
            target_duration_seconds_min IS NOT NULL AND target_duration_seconds_max IS NOT NULL
            AND target_duration_seconds_min > 0 AND target_duration_seconds_max > 0
            AND target_duration_seconds_min <= target_duration_seconds_max
        )
    ),
    CONSTRAINT ck_template_exercises_distance_pair CHECK (
        (target_distance_meters_min IS NULL AND target_distance_meters_max IS NULL) OR (
            target_distance_meters_min IS NOT NULL AND target_distance_meters_max IS NOT NULL
            AND target_distance_meters_min > 0 AND target_distance_meters_max > 0
            AND target_distance_meters_min <= target_distance_meters_max
        )
    ),
    CONSTRAINT fk_template_exercises_template_id_templates
        FOREIGN KEY (template_id) REFERENCES templates (id) ON DELETE CASCADE,
    CONSTRAINT fk_template_exercises_exercise_id_exercises
        FOREIGN KEY (exercise_id) REFERENCES exercises (id) ON DELETE RESTRICT
);
CREATE INDEX ix_template_exercises_id ON template_exercises (id);
CREATE INDEX ix_template_exercises_template_id ON template_exercises (template_id);
CREATE INDEX ix_template_exercises_exercise_id ON template_exercises (exercise_id);

CREATE TABLE "workout_exercises" (
    id                              INTEGER NOT NULL,
    workout_id                      INTEGER NOT NULL,
    exercise_id                     INTEGER NOT NULL,
    order_index                     INTEGER NOT NULL,
    planned_sets                    INTEGER,   -- frozen Start snapshot; NULL if ad-hoc
    planned_reps_min                INTEGER,
    planned_reps_max                INTEGER,
    planned_duration_seconds_min    INTEGER,
    planned_duration_seconds_max    INTEGER,
    planned_distance_meters_min     INTEGER,
    planned_distance_meters_max     INTEGER,
    PRIMARY KEY (id),
    CONSTRAINT ck_workout_exercises_planned_sets_positive
        CHECK (planned_sets IS NULL OR planned_sets > 0),
    CONSTRAINT ck_workout_exercises_planned_reps_pair CHECK (
        (planned_reps_min IS NULL AND planned_reps_max IS NULL) OR (
            planned_reps_min IS NOT NULL AND planned_reps_max IS NOT NULL
            AND planned_reps_min > 0 AND planned_reps_max > 0
            AND planned_reps_min <= planned_reps_max
        )
    ),
    CONSTRAINT ck_workout_exercises_planned_duration_pair CHECK (
        (planned_duration_seconds_min IS NULL AND planned_duration_seconds_max IS NULL) OR (
            planned_duration_seconds_min IS NOT NULL AND planned_duration_seconds_max IS NOT NULL
            AND planned_duration_seconds_min > 0 AND planned_duration_seconds_max > 0
            AND planned_duration_seconds_min <= planned_duration_seconds_max
        )
    ),
    CONSTRAINT ck_workout_exercises_planned_distance_pair CHECK (
        (planned_distance_meters_min IS NULL AND planned_distance_meters_max IS NULL) OR (
            planned_distance_meters_min IS NOT NULL AND planned_distance_meters_max IS NOT NULL
            AND planned_distance_meters_min > 0 AND planned_distance_meters_max > 0
            AND planned_distance_meters_min <= planned_distance_meters_max
        )
    ),
    FOREIGN KEY (workout_id)  REFERENCES workouts (id)  ON DELETE CASCADE,
    FOREIGN KEY (exercise_id) REFERENCES exercises (id) ON DELETE RESTRICT
);
CREATE INDEX ix_workout_exercises_workout_id  ON workout_exercises (workout_id);
CREATE INDEX ix_workout_exercises_exercise_id ON workout_exercises (exercise_id);
CREATE INDEX ix_workout_exercises_id          ON workout_exercises (id);

CREATE TABLE "sets" (
    id                  INTEGER NOT NULL,
    workout_exercise_id INTEGER NOT NULL,
    reps                INTEGER,                 -- nullable since Phase 3
    order_index         INTEGER NOT NULL,
    weight_kg           NUMERIC(6, 2),           -- nullable; 0 ≠ NULL
    duration_seconds    INTEGER,
    distance_meters     INTEGER,
    rpe                 NUMERIC(3, 1),
    rir                 INTEGER,
    set_type            VARCHAR(16) DEFAULT 'working' NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT ck_sets_set_type
        CHECK (set_type IN ('warmup', 'working', 'dropset')),
    CONSTRAINT ck_sets_reps_positive
        CHECK (reps IS NULL OR reps > 0),
    CONSTRAINT ck_sets_weight_kg_nonneg
        CHECK (weight_kg IS NULL OR weight_kg >= 0),
    CONSTRAINT ck_sets_duration_positive
        CHECK (duration_seconds IS NULL OR duration_seconds > 0),
    CONSTRAINT ck_sets_distance_positive
        CHECK (distance_meters IS NULL OR distance_meters > 0),
    CONSTRAINT ck_sets_rpe_range
        CHECK (rpe IS NULL OR (rpe >= 0 AND rpe <= 10)),
    CONSTRAINT ck_sets_rir_range
        CHECK (rir IS NULL OR (rir >= 0 AND rir <= 5)),
    FOREIGN KEY (workout_exercise_id) REFERENCES workout_exercises (id) ON DELETE CASCADE
);
CREATE INDEX ix_sets_workout_exercise_id ON sets (workout_exercise_id);
CREATE INDEX ix_sets_id ON sets (id);

CREATE TABLE workout_sync_receipts (          -- one row per sync operation (§2.18)
    user_id      INTEGER NOT NULL,
    operation_id VARCHAR(36) NOT NULL,        -- client UUID
    fingerprint  VARCHAR(64) NOT NULL,        -- hash of the request
    result       JSON,                        -- response returned again on a retry
    PRIMARY KEY (user_id, operation_id),
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE export_tokens (                  -- at most one per user (§2.20)
    user_id    INTEGER NOT NULL,
    token_hash VARCHAR(64) NOT NULL,          -- SHA-256, never the token
    created_at DATETIME NOT NULL,
    PRIMARY KEY (user_id),
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    UNIQUE (token_hash)
);
```

## Alembic bookkeeping table (added by Phase 1)

```sql
CREATE TABLE alembic_version (
    version_num VARCHAR(32) NOT NULL,
    CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num)
);
```

It holds exactly one row. At head it is **`c4e8b7a15d20`** (it held `f3f47238398b` after Phase 1,
`da9c526717c0` after Phase 2, `88e993067758` after Phase 3, `68505223da63` after
Phase 4, and `0153e917bf85` after Phase 5). This is Alembic's own bookkeeping — it is **not** part of the domain model,
has no relationships, and must never be edited by hand.

## Uniqueness rules, stated plainly

| Rule | Enforced by |
|---|---|
| A global's normalized name is unique among globals | `uq_exercises_global_name_normalized` (partial) |
| A global's slug is unique among globals | `uq_exercises_global_slug` (partial) |
| A user's normalized names are unique among *their* exercises | `uq_exercises_personal_name_normalized` (partial) |
| A global's normalized template name is unique among globals | `uq_templates_global_name_normalized` (partial) |
| A user's normalized template names are unique among *their* templates | `uq_templates_personal_name_normalized` (partial) |
| A global template name and a personal template name may overlap | the two template scopes being separate partial indexes |
| A global name and a personal name may overlap | the two scopes being separate partial indexes |
| Globals have a slug, personal exercises do not | `ck_exercises_slug_scope` |
| No duplicate tracking type per exercise | `uq_exercise_tracking_type` |
| At most one primary metric per exercise | `uq_exercise_tracking_primary` (partial) |
| At least one primary metric per exercise | **service layer only** (not expressible in SQLite) |
| No duplicate synonym on the same exercise+locale | `uq_exercise_synonyms_scope` |
| No two globals share a synonym; no two of a user's exercises share one | **service layer only** |
| A personal synonym may reuse a global synonym's text | deliberate **absence** of `UNIQUE(locale, synonym_normalized)` |

⚠️ Owner-scoped synonym uniqueness is intentionally *not* in the schema: ownership lives on
`exercises.user_id` and a SQLite index cannot span a join, and a global `UNIQUE(locale, synonym)`
would break the locked rule that a personal alias may reuse a global one (§4.5). Denormalizing
`user_id` onto `exercise_synonyms` was considered and rejected — the locked conceptual schema for the
table does not include it, and a duplicated owner column can drift. The resolver's ambiguity result
is the backstop if duplicates ever appear anyway.

Archived exercises still hold their normalized name: the partial indexes do not exclude them, so a
user cannot reuse the name of their own archived exercise. That is deliberate — silently allowing it
would break any future restore.

## Relationships and deletion behavior

| From | To | Cardinality | DB-level | ORM-level |
|---|---|---|---|---|
| `User` | `Workout` | 1 → N | `ON DELETE CASCADE` | `cascade="all, delete-orphan"` |
| `User` | `Template` (personal) | 1 → N | `ON DELETE CASCADE` | `cascade="all, delete-orphan"` |
| `User` | `Exercise` (personal) | 1 → N | `ON DELETE CASCADE` | **no ORM relationship** — see note below |
| `Template` | `TemplateExercise` | 1 → N | `ON DELETE CASCADE` | `cascade="all, delete-orphan"`, `order_by=order_index` |
| `TemplateExercise` | `Exercise` | N → 1 | `ON DELETE RESTRICT` | plain `relationship`, catalog rows are never deleted |
| `Workout` | `Template` (provenance) | N → 0..1 | `ON DELETE SET NULL` | plain `relationship`; service also clears the FK because PRAGMA is off |
| `Workout` | `WorkoutExercise` | 1 → N | `ON DELETE CASCADE` | `cascade="all, delete-orphan"`, `order_by=order_index` |
| `WorkoutExercise` | `Exercise` | N → 1 | `ON DELETE RESTRICT` | plain `relationship`, catalog rows are never deleted |
| `WorkoutExercise` | `Set` | 1 → N | `ON DELETE CASCADE` | `cascade="all, delete-orphan"`, `order_by=order_index` |
| `Exercise` | `ExerciseTracking` | 1 → N | `ON DELETE CASCADE` | `cascade="all, delete-orphan"`, `order_by=id` |
| `Exercise` | `ExerciseSynonym` | 1 → N | `ON DELETE CASCADE` | `cascade="all, delete-orphan"`, `order_by=id` |

`User → Exercise` has **no `User.exercises` ORM relationship**: nothing consumes it, and there is no
user-deletion path in the application. Combined with the PRAGMA below, that means deleting a user by
raw SQL would orphan their personal exercises. Add the relationship (mirroring `User.workouts`) if a
delete-account feature ever lands.

When replacing `Exercise.tracking` or `Exercise.synonyms`, the service clears the collection and
**flushes before** assigning the new rows. SQLAlchemy's default save-before-delete flush order would
otherwise INSERT the new rows before DELETEing the old ones and trip the unique indexes.

✅ **SQLite runtime FK enforcement — resolved in Phase 7.**
`app/core/database.py::make_engine` sets `PRAGMA foreign_keys=ON` on every
application SQLite connection. Alembic `env.py` still creates its own engine
**without** that listener so batch rebuilds keep their historical FK-off
assumption. A default `sqlite3.connect('gym.db')` still reads pragma `0`
(connection-local); `PRAGMA foreign_key_check` on the live file is clean.

At the **application** engine, CASCADE / RESTRICT / SET NULL are now enforced.
Alembic batch rebuilds still run with FK off, which is required for SQLite
table rewrites. Do not attach `make_engine` to `alembic/env.py`.

---

# 4. DOMAIN DECISIONS — LOCKED

> These are finalized. Implement them as written. Do not redesign, re-debate, or "improve" them
> without an explicit new instruction from the project owner. None of this is implemented yet
> (except where §2 says otherwise).

## 4.1 Template vs. Session

- **Template and Workout Session are separate entities.**
- Templates contain **intent/targets only**, never actual performance.
- Sessions contain **actual performance**.
- A Session is an **independent snapshot** once created from a template.
- **Editing a Session never modifies its template.**
- **Global templates are immutable.**
- Users can own **personal templates**.
- **Starting a template creates a Session directly** (no intermediate draft step).
- **Personalizing a global template creates a "My Template"** (a personal copy).

## 4.2 "Save Session as My Template" derivation rules

Deriving a template from a performed Session:

- Only exercises with **at least one actually recorded Set** are included.
- Only **actually recorded** Sets count toward generated targets.
- `target_sets` = number of performed Sets.
- reps targets = **MIN/MAX of actually recorded reps**.
- duration targets = **MIN/MAX of recorded duration**.
- distance targets = **MIN/MAX of recorded distance**.
- **The template stores no target weight.**
- The template name is **prefilled** when saving but **editable**.
- **Duplicate personal template names must be rejected** with an error — never auto-suffixed
  ("… (2)" is forbidden).

## 4.3 Tracking model

- `TrackingType` = `reps` | `duration` | `distance`.
- **Weight is NOT a tracking type.** It is an optional attribute of a Set.
- An Exercise has **exactly one primary tracking metric** and **zero or more secondary metrics**.
- A Set **must contain the primary metric**.
- Secondary metrics are optional.
- **Exercise tracking is relational, not JSON.**

## 4.4 Set model

- `weight_kg` **nullable**.
- `weight_kg = 0` is **valid and semantically distinct from NULL** (bodyweight/unloaded vs. unknown).
- Weight precision: **DECIMAL(6,2)**.
- `duration_seconds` INTEGER nullable.
- `distance_meters` INTEGER nullable.
- `RPE` nullable, range **0–10 in 0.5 increments**.
- `RIR` nullable INTEGER **0–5**, where **5 means "5+"**.
- **RPE and RIR are independent** (no derivation of one from the other).
- `set_type` = `warmup` | `working` | `dropset`, default **`working`**.
- **RPE/RIR remain backend-only for now** (no UI).

## 4.5 Exercises

- Support **global exercises** and **user-owned personal exercises**.
- Global exercise: `user_id = NULL`.
- Personal exercise belongs to exactly one user.
- **Minimum personal exercise creation = name + tracking.** All other metadata is optional.
- Personal exercise tracking is **editable until the first actual Set is recorded**; after that,
  **tracking becomes immutable**.
- **Archiving** a personal exercise **preserves historical Session references**.
- An archived exercise **disappears from normal lists and pickers**.
- **No archived/restore UI for now.**
- When a personal exercise is archived, **remove it from future personal templates**.
- **Never modify historical Sessions.**
- The same user **cannot have duplicate normalized personal exercise names**.
- Personal **synonyms are optional**.
- Synonym normalization = **trim + lowercase + collapse internal spaces**.
- **Personal aliases override global aliases** during resolution.
- **Resolution priority:**
  1. personal exact name
  2. personal synonym
  3. global exact name
  4. global synonym
- **Global synonym uniqueness must NOT prevent a personal alias from reusing the same text.**
- Global exercises have **stable unique slugs**.
- Personal exercises **do not require slugs** — use their IDs.

## 4.6 Session

- `started_at` is **timezone-aware**.
- `ended_at` **nullable**.
- `ended_at IS NULL` → **active**.
- `ended_at IS NOT NULL` → **completed**.
- **No explicit Session status enum yet** (derive state from `ended_at`).
- Completed Sessions **remain editable** for corrections.
- **Editing a completed Session does not change `ended_at`.**
- **Do not implement audit/version history yet.**

## 4.7 API design

- Move toward **granular resources**.
- **Sets must have stable IDs.**
- **Do NOT update workouts by deleting and recreating all child Sets.**
- Required conceptual operations:
  - `POST /workout-exercises/{id}/sets`
  - `PATCH /sets/{set_id}`
  - `DELETE /sets/{set_id}`
- The **same principle applies** to adding/removing Session exercises.
- `order_index` remains **compact**: after insertion/deletion, **normalize to `0..N`**.
- **Reordering must never change entity IDs.**

## 4.8 Storage strategy

- **Prefer relational tables** for queryable domain relationships and taxonomies.
- **JSON only** for future optional/non-essential metadata.
- **Do not introduce unnecessary taxonomy tables yet.**

## 4.9 Canonical units

- canonical weight = **kg**
- canonical duration = **seconds**
- canonical distance = **meters**

All storage uses canonical units. Any unit conversion is a presentation concern.

---

# 5. IMPORTANT CURRENT TECHNICAL DEBT

> ✅ **Resolved by Phase 1** and removed from this list: *"No Alembic"* and
> *"`Base.metadata.create_all()` is used at runtime"*. Alembic 1.13.3 now owns schema evolution,
> baseline `f3f47238398b`, and `create_all()` is gone from the startup path and the seeder (§2.9).
>
> ✅ **Resolved by Phase 2** and removed from this list: *"the exercise catalog is read-only with no
> ownership model"*. Phase 2 resolved **none** of the items below — it deliberately touched no Set
> column and no runtime PRAGMA — but it did add items 15–19.
>
> ✅ **Resolved by Phase 3** and removed from this list: *"Set requires NOT NULL reps+weight"* and
> *"`weight` is FLOAT"*. Numbers of the remaining items are **not** renumbered, so cross-references
> such as §5.5 / §5.12 stay stable. Phase 3 added items 20–21.
>
> ✅ **Resolved by Phase 4** and removed from this list: *"The `Template` entity does not exist at
> all"* (old item 7) and the deferred archive→template cleanup. Phase 4 added item 22.
>
> ✅ **Resolved by Phase 5** and removed from this list: *"The current workout update rebuilds
> WorkoutExercise and Set rows"* (old item 5) and the missing Session clocks / granular Set
> APIs. Phase 5 added items 23–24. Numbers of remaining items are **not** renumbered.

1. **SQLite holds existing real data** (`backend/gym.db`, 9 users / 8 workouts / 58 sets). Migrations
   must be non-destructive. See §6.
4. ✅ **Resolved.** `frontend/src/api/sets.js` no longer calls nonexistent routes, and
   `api_contract.md` lists the real ones.
5. ✅ **Resolved by Phase 5.** PUT reconciles children in place. Pre-Phase-5 ID gaps remain
   as historical fingerprint (17 WE / max 32; 58 Sets / max 98) and are not data loss.
6. **A workout created without `date` gets the server's local day** (`date.today()`), which can differ
   from the user's day around midnight. The frontend always sends its own **local** `YYYY-MM-DD`
   (`utils/format.js::toDateInputValue`); the assistant's `create_session` without a date does not.
7. ✅ **Resolved by Phase 4.** Template is a separate domain (`templates` / `template_exercises`).
8. ✅ **Resolved by Phase 7.** Obsolete Workout-as-template TODOs removed from
    `workouts/routes.py` and `workouts/schemas.py`. §4.1 still forbids `is_template`.
9. ✅ **Resolved by Phase 7.** pytest + Vitest + optional GitHub CI. Tests never use `gym.db`.
10. ✅ **Resolved by Phase 7 for model defaults.** `created_at` uses `utc_now_naive`;
    `Workout.date` default matches the service (`date.today()`). Historical rows unchanged.
11. ✅ **Resolved by Phase 7.** `api/sets.js` is live (Phase 6). RestTimer / legacy Button/Input
    deleted. `updateWorkout` frontend wrapper removed. Backend PUT + ID-less fallback remain.
12. ✅ **Resolved by Phase 7.** Runtime `PRAGMA foreign_keys=ON` on app connections.
    Alembic remains FK-off. See §3.
13. ⚠️ **The baseline migration's `downgrade()` is destructive.** `downgrade()` on `f3f47238398b`
    drops every table — against the real populated `backend/gym.db` that is total, unrecoverable
    data loss. It exists only so the revision is reversible on throwaway databases.
    **Never run it against the real `gym.db`.**
14. **Stale documentation**: `PRD.md` and `architecture.md` disagree with reality and/or with §4
    (details in §2.8) and say so in their banners. `docs/decision-log.md` is empty.
15. **`ExerciseOut.primary_tracking_type` is a required field**, so an exercise row with no primary
    tracking row would make `GET /api/exercises` return **500** rather than degrade. Nothing can
    produce that state today (the migration backfilled all 23, the service always writes tracking in
    the same transaction, and the seeder heals a global that is missing it), and the strictness is
    intentional — it encodes "exactly one primary metric". Be aware of it if you ever insert
    exercises by raw SQL.
16. **Two invariants live only in the service layer**, not in the schema: "at least one primary
    tracking metric per exercise", and owner-scoped synonym uniqueness (§3). A raw-SQL writer can
    violate both. The resolver reports ambiguity rather than crashing if the second one is violated.
17. **No `User.exercises` ORM relationship**, so deleting a user by raw SQL orphans their personal
    exercises while `PRAGMA foreign_keys` is off (§3). Harmless today — there is no delete-account
    path — but it must be added alongside one.
18. **The seeded global synonym list is a curated starting point, not a complete alias set.**
    26 aliases across 18 of the 23 seeded exercises (`app/seed/exercises_seed.py`); `calf-raise`,
    `face-pull`, `front-squat`, `hanging-leg-raise` and `leg-press` have none. Aliases that name a
    *different* movement were deliberately excluded ("Chin Up" for a pull-up, "Hanging Knee Raise"
    for a hanging leg raise, "Bicep Curl" for either curl variant). Expect to curate this.
19. **`exercise_synonyms.locale` is optional on resolve.** Seeded synonyms remain `en`. Omitting
    `locale` still matches every locale; a provided locale filters synonym levels only. Exact
    names stay locale-independent. Full i18n / extra locale catalogs are still later work.
20. ✅ **Resolved by Phase 6.** `SetIn` / `SetPatch` / `SetOut` use `weight_kg` only.
    The frontend no longer reads or writes `weight`.
21. **Historical plank set id 38 has no `duration_seconds`.** It was recorded under the old
    reps+weight schema (`reps=200`, `weight_kg=96`) and was deliberately not rewritten. Reads
    succeed; a PUT of workout 5 that resubmits that set without `duration_seconds` is a 422
    until Phase 6 can send duration. Do not invent a duration in a later migration. Saving
    workout 5 as a template derives `target_reps 200–200` and NULL duration — that is correct.
22. **Legacy ID-less PUT is remaining compatibility debt.** The live editor does not
    call PUT. Tests cover ID-bearing preserve and ambiguous ID-less reject. Do not
    remove the backend route.
23. **Historical `started_at` / `ended_at` are date-midnight UTC sentinels**, not real gym
    clocks. Workout 9 is the proof case: `date=2026-07-02`, `created_at=2026-07-03 07:00:55`.
    Do not later "fix" those timestamps from `created_at`. New Sessions get real `now(UTC)`.
24. **`get_workout` / `get_workout_exercise` use `populate_existing=True`** so reorder
    results are returned in `order_index` order even when the Session object is already in
    the identity map (`expire_on_commit=False`). Do not drop that without another way to
    refresh collection order.

## 5.1 Fixed during Phase 1 — pre-existing `seed_db` bug

`backend/scripts/seed_db.py` was **already broken on any fresh database before Phase 1**, and this
was fixed as part of the phase.

- **Cause:** the script imported only `app.auth.models` and `app.exercises.models`. The
  **`app.workouts.models` import was missing**, so when SQLAlchemy configured its mapper registry,
  `User.workouts = relationship("Workout")` could not resolve the name.
- **Symptom:** **mapper configuration failed on a fresh DB** — the first query raised
  `InvalidRequestError: When initializing mapper Mapper[User(users)], expression 'Workout' failed to
  locate a name ('Workout')`.
- **Why it was invisible:** the old `Base.metadata.create_all()` call did **not** mask it —
  `create_all` operates on `MetaData` and never configures mappers. It simply went unnoticed because
  the existing `gym.db` was already seeded, so nobody re-ran the seeder against an empty database.
- **Confirmed pre-existing**, not a Phase 1 regression: replaying the original file's exact logic
  (including its `create_all` call) against a clean database fails identically on the pre-Phase-1
  version of the file.
- **Fix:** added the missing `from app.workouts import models` import. One line.
  **No domain behavior changed** — at that point the seeder was still the same idempotent
  upsert-by-*name* over the same 23 exercises. (Phase 2 later re-keyed it to `slug` — §2.10.)
  Leaving it broken would have been indistinguishable from a Phase 1 regression.

## 5.2 Deliberately deferred by Phase 2 — integration points to honour

These are **not** oversights. Each is a locked decision whose prerequisite does not exist yet.

| Deferred behavior | Where it belongs | Why it could not be done now |
|---|---|---|
| ✅ **"A Set must contain the Exercise primary metric"** (§4.3) | **done in Phase 3** | Service-layer write check against `exercise_tracking`. Historical set 38 is grandfathered on read (§5.21). |
| ✅ **"Archiving a personal exercise removes it from future personal templates"** (§4.5) | **done in Phase 4** | `archive_personal_exercise` deletes the owner's personal `TemplateExercise` rows for that id. Sessions are not rewritten. |
| **Full frontend adaptation** — tracking UI, personal-exercise UI, archived/restore views, `ExercisePicker` redesign | **Phase 6 — Frontend adaptation** | Phase 2 was backend-scoped. The single one-line null-safety guard in `ExercisePicker.jsx` (§2.10) is a compatibility fix, not adaptation. |
| **`PRAGMA foreign_keys=ON` at runtime** | still undecided (§5.12) | A runtime behavior change, not infrastructure. Phase 2 confirmed again that it is not needed for safe migrations and left it alone. |
| ✅ **HTTP resolver endpoint** | **done in Phase 8** | `POST /api/exercises/resolve` plus Template resolve, active Sessions, and an internal command executor (§2.16). |
| **Restore-from-archive** | not scheduled | §4.5 says "no archived/restore UI for now". No API either, so nothing has to be un-built later. The archived row keeps its normalized name precisely so a restore stays possible (§3). |

## 5.3 Deliberately deferred by Phase 3

These are **not** oversights.

| Deferred behavior | Where it belongs | Why it was left |
|---|---|---|
| ✅ **Granular Set APIs and replacing the destructive PUT** (§4.7, old §5.5) | **done in Phase 5** | Nested PUT now reconciles in place. |
| ✅ **Frontend tracking UI** — duration/distance, optional `weight_kg`, drop `weight` alias | **done in Phase 6** | RPE/RIR and `set_type` remain backend-only (no UI). |
| ✅ **Templates** | **done in Phase 4** | Separate Template domain + Session snapshot. |
| **`PRAGMA foreign_keys=ON` at runtime** | still undecided (§5.12) | Left alone again. Not required for the `sets` rebuild. |

## 5.4 Deliberately deferred by Phase 4

These are **not** oversights.

| Deferred behavior | Where it belongs | Why it was left |
|---|---|---|
| ✅ **Granular Session/Set APIs and non-destructive PUT** (§4.7, old §5.5) | **done in Phase 5** | Stable child ids; granular WE/Set routes. |
| ✅ **`started_at` / `ended_at` Session lifecycle** (§4.6) | **done in Phase 5** | Historical sentinels; Start is active. |
| ✅ **Frontend template UI** — list/start/personalize/save-as-template, planned_* drafts, last-weight | **done in Phase 6** | `frontend/src/api/templates.js` + Templates tab. |
| **Global template catalog / seeder** | later | Schema supports globals; zero rows after migration is valid. |
| **`PRAGMA foreign_keys=ON` at runtime** | still undecided (§5.12) | Left alone again. Service-layer cleanup covers archive and Template delete. |

## 5.5 Deliberately deferred by Phase 5

These are **not** oversights.

| Deferred behavior | Where it belongs | Why it was left |
|---|---|---|
| ✅ **Frontend adaptation** — granular live editor, Active/Completed, `weight_kg`, Template Start/save, tracking fields | **done in Phase 6** | PUT kept as unused fallback. |
| **User timezone column / client-supplied `started_at`** | later | New Sessions use server UTC clocks and client/local `date`. No TZ field. |
| **`PRAGMA foreign_keys=ON` at runtime** | still undecided (§5.12) | Left alone again. Not required for the `workouts` rebuild. |

---

# 6. DATA SAFETY

> **Read this before touching the database.**

- **The deployed site has its own database** on the server (`~/gym-data/gym.db`). `auto-deploy.sh`
  takes a snapshot before every deploy and keeps the last 10. The rules below apply to it too.
- **`backend/gym.db` contains existing real data.** It is git-ignored, so it exists **only on the
  owner's machine** — there is no copy in the repository and **no remote backup**. Losing it is
  permanent.
- **It must never be reset, deleted, or recreated casually.** Do not drop tables, do not truncate,
  do not re-seed destructively. (`create_all()` no longer exists anywhere in the codebase.)
- ✅ **Alembic was introduced using the baseline + stamp approach** (done in Phase 1): the initial
  revision `f3f47238398b` reproduces the schema exactly, and the existing database was **stamped**
  with it rather than upgraded through it, so no DDL ever ran against the populated tables. From
  here on, every schema change is an **incremental revision** on top of that baseline.
- ⚠️ **Never run `alembic downgrade` against `backend/gym.db`.** The baseline's `downgrade()` drops
  every table (§5.13). `da9c526717c0`'s own `downgrade()` refuses if any personal exercise exists,
  and otherwise drops the Phase 2 columns and tables. `88e993067758`'s `downgrade()` refuses if any
  Set would lose Phase 3 data, and otherwise restores the old `reps`+`weight` table.
  `68505223da63`'s `downgrade()` refuses if any template, provenance, or planned snapshot exists.
  `0153e917bf85`'s `downgrade()` refuses if any Session is active or any `started_at` is not
  the date-midnight sentinel.
- **Preserve all existing rows AND their primary key values.** Existing IDs are referenced by
  foreign keys and are user-visible in URLs (`/workouts/:id`).
- **Create a backup file before any destructive SQLite migration.** SQLite has limited `ALTER TABLE`
  support, so column type/nullability changes typically require the
  *create new table → copy data → drop old → rename* pattern; Alembic's `batch_alter_table` does
  this. Always copy `gym.db` to a timestamped file first, and verify row counts afterwards.

## Recorded row counts (measured 2026-09-07, after Phase 6 usage + Phase 7)

> Measured on the owner's PC before the three later migrations. Upgrading to `c4e8b7a15d20` adds 12
> exercises, 12 tracking rows and 25 synonyms, and the `workout_sync_receipts` and `export_tokens` tables.

| Table | Rows | `max(id)` |
|---|---|---|
| `users` | **9** | 9 |
| `exercises` | **23** | 23 |
| `workouts` | **9** | 10 |
| `workout_exercises` | **18** | 33 |
| `sets` | **62** | 102 |
| `exercise_tracking` | **23** | 23 |
| `exercise_synonyms` | **26** | 26 |
| `templates` | **0** | — |
| `template_exercises` | **0** | — |

Phase 7 tests did **not** change these counts. Workout **10** (user 8) is real Phase 6
usage: WE **33**, Sets **99–102**, real UTC clocks (not midnight sentinels). Historical
rows 1–9 remain date-midnight sentinels. Every `source_template_id` is NULL. Every
historical `planned_*` is NULL. Workout 9 = 2026-07-02T00:00:00Z. Set 38 unchanged.

`alembic_version` held **`0153e917bf85`** at that time.

Extra facts useful as invariants: workouts per user = `{user 7: 1, user 8: 6, user 9: 2}`;
`sets` with `weight_kg = 0`: **0**; `sets` with non-null duration/distance/RPE/RIR: **0**;
set 38 remains `reps=200`, `weight_kg=96`, `duration_seconds=NULL`; `pragma foreign_key_check`
and `pragma integrity_check` both clean. The gaps between row counts and `max(id)` are expected
— they are the fingerprint of the PUT-rebuild churn described in §5.5, not data loss.

Phase 2 invariants still hold: all 23 exercises are global and active; exactly one primary
tracking row per exercise; `plank` is the only primary that is not `reps`.

**Any migration must leave these counts identical unless the migration's explicit purpose is to
change data.**

## Backups

| Snapshot | Taken |
|---|---|
| `backend/gym.db.backup-20260830-225004` (73,728 bytes) | immediately before Phase 1 |
| `backend/gym.db.backup-20260901-085211` (81,920 bytes) | at the start of the Phase 2 session |
| `backend/gym.db.backup-20260901-091115` (81,920 bytes) | immediately before applying `da9c526717c0` — **Phase 2 rollback point** |
| `backend/gym.db.backup-20260906-225407` (151,552 bytes) | immediately before applying `88e993067758` — **Phase 3 rollback point** |
| `backend/gym.db.backup-20260906-230914` (155,648 bytes) | immediately before applying `68505223da63` — **Phase 4 rollback point** |
| `backend/gym.db.backup-20260906-232829` (208,896 bytes) | immediately before applying `0153e917bf85` — **this is the Phase 5 rollback point** |

They are git-ignored via the `*.db.backup-*` rule added to `backend/.gitignore` — the pre-existing
`*.db` rule did **not** match it, so without that rule real user data would have been committed.

Phase 3's migration was **rehearsed on a full copy of `gym.db`** (including a downgrade/re-upgrade
round trip) and passed the verification suite there *before* being applied to the real file. Do
the same for later phases: SQLite batch rebuilds are the riskiest thing in this project.

---

# 7. NEXT IMPLEMENTATION PHASE

## ✅ PHASE 1 — Alembic Foundation: **COMPLETED**

Delivered: Alembic 1.13.3 installed and configured, baseline revision **`f3f47238398b`**,
`backend/gym.db` preserved and **stamped** (not upgraded) at that baseline, `create_all()` removed
from application startup and from the seeder, `alembic current`/`heads` aligned, row counts
unchanged (9 / 23 / 8 / 17 / 58). Full detail in **§2.9**. Do not redo this work.

Deliberately **not** done in Phase 1, still open: `PRAGMA foreign_keys=ON` (§5.12), and any test
suite (§5.9).

## ✅ PHASE 2 — Exercise Domain: **COMPLETED**

Delivered: revision **`da9c526717c0`** on top of the baseline. Global vs. personal ownership,
persisted normalized names, stable global slugs, relational tracking metadata
(`exercise_tracking`), synonyms (`exercise_synonyms`), the four-level name/synonym resolver, the
tracking freeze after first recorded Set, soft archiving, personal create/update/archive endpoints,
ownership- and archive-aware workout validation, and a slug-keyed idempotent seeder. All 23 existing
exercises kept their ids and became global; row counts unchanged (9 / 23 / 8 / 17 / 58). Full detail
in **§2.10**, resulting schema in **§3**. Do not redo this work.

Deliberately **not** done in Phase 2, still open: everything in **§5.2**, plus
`PRAGMA foreign_keys=ON` (§5.12) and a test suite (§5.9).

## ✅ PHASE 3 — Set & Tracking: **COMPLETED**

Delivered: revision **`88e993067758`** on top of `da9c526717c0`. Nullable `reps`, `weight_kg`
`DECIMAL(6,2)` (0 distinct from NULL), `duration_seconds`, `distance_meters`, RPE (0–10 / 0.5),
RIR (0–5), `set_type` default `working`, and service-layer primary-metric validation on write.
All 58 existing sets kept their ids; set 38 was not rewritten. Nested workout routes only — no
granular Set APIs, no PUT rewrite, no frontend redesign. Full detail in **§2.11**, resulting
schema in **§3**. Do not redo this work.

Deliberately **not** done in Phase 3, still open: everything in **§5.3**, plus
`PRAGMA foreign_keys=ON` (§5.12) and a test suite (§5.9).

## ✅ PHASE 4 — Templates: **COMPLETED**

Delivered: revision **`68505223da63`** on top of `88e993067758`. Separate `Template` /
`TemplateExercise` domain (global immutable + personal editable), Start copies targets onto
`WorkoutExercise.planned_*` with **zero Set rows**, optional `Workout.source_template_id`,
personalize deep-copy, save-Session-as-template derivation from recorded Sets, and archive
cleanup of the owner's personal templates. Existing 8 Sessions kept their ids; planned_* and
provenance are NULL. No frontend, no granular Set APIs, no `started_at`/`ended_at`. Full
detail in **§2.12**, resulting schema in **§3**. Do not redo this work.

Deliberately **not** done in Phase 4, still open: everything in **§5.4**, plus
`PRAGMA foreign_keys=ON` (§5.12) and a test suite (§5.9).

## ✅ PHASE 5 — Granular Session/Set APIs: **COMPLETED**

Delivered: revision **`0153e917bf85`** on top of `68505223da63`. Timezone-aware
`started_at` / nullable `ended_at` on `Workout` (no table rename, no status enum),
historical date-midnight UTC backfill, non-destructive PUT reconcile, granular
WorkoutExercise and Set APIs, scalar PATCH, complete, compact `order_index`.
Existing 8 Sessions kept their ids; child ids unchanged. Narrow non-visual
frontend ID plumbing only. Full detail in **§2.13**, resulting schema in **§3**.
Do not redo this work.

Deliberately **not** done in Phase 5, still open: everything in **§5.5**, plus
`PRAGMA foreign_keys=ON` (§5.12) and a test suite (§5.9).

## ✅ PHASE 6 — Frontend adaptation: **COMPLETED**

Delivered: tracking-aware live Session editor, Templates UI, granular writes,
`GET /exercises/last-weights`, tracking on `ExerciseRefOut`, `weight` alias
retired. No migration. Full detail in **§2.14**. Do not redo this work.

## ✅ PHASE 7 — Stabilization & Tests: **COMPLETED**

Delivered: pytest + isolated SQLite/Alembic/seed harness, Vitest `tracking.js`
suite, `npm run build` gate, GitHub CI, runtime `PRAGMA foreign_keys=ON` on
app connections only, small UI hardening, dead-code cleanup. No migration, no
AI, no voice. Full detail in **§2.15**. Do not redo this work.

## ✅ PHASE 8 — AI Readiness: **COMPLETED**

Delivered: `POST /api/exercises/resolve` (exact match, optional locale,
ambiguity, no leaks), `POST /api/templates/resolve`, `GET /api/workouts/active`,
internal `app/commands` executor that calls existing services only. No
migration, no LLM/provider, no voice, no frontend. Full detail in **§2.16**.
Do not redo this work.

## ✅ PHASE 9 — Voice Assistant: **COMPLETED**

Delivered: Web Speech API + typed fallback, `POST /api/assistant/interpret`
and `/execute`, OpenAI Responses Structured Outputs, Phase 8 execution
boundary, Session context, confirmation/clarification, compound/incremental
rules, in-process interpret rate limit. No migration. Full detail in
**§2.17**. Do not redo this work.

The planned 1–9 roadmap is complete. Unscheduled follow-up is in **§9**.

---

# 8. FUTURE IMPLEMENTATION ORDER

> Use **this** numbering from now on. It supersedes the older frontend-era "Phase 5 Step N"
> numbering.

| Phase | Scope | Status |
|---|---|---|
| **Phase 1** | Alembic Foundation — Alembic + baseline `f3f47238398b` of the existing DB (§2.9) | ✅ **COMPLETED** |
| **Phase 2** | Exercise Domain — global vs. personal, slugs, synonyms/aliases, tracking metadata, archiving (per §4.5) — revision `da9c526717c0` (§2.10) | ✅ **COMPLETED** |
| **Phase 3** | Set / tracking domain (Set-side tracking validation, nullable `weight_kg` as DECIMAL(6,2), duration, distance, RPE, RIR, `set_type` — per §4.3/§4.4) — revision `88e993067758` (§2.11) | ✅ **COMPLETED** |
| **Phase 4** | Templates (separate entity, global immutable + personal, start-template-creates-Session, save-Session-as-My-Template derivation — per §4.1/§4.2) — revision `68505223da63` (§2.12) | ✅ **COMPLETED** |
| **Phase 5** | Granular Session/Set APIs (stable IDs, `POST /workout-exercises/{id}/sets`, `PATCH`/`DELETE /sets/{id}`, `order_index` normalization, `started_at`/`ended_at` — per §4.6/§4.7) — revision `0153e917bf85` (§2.13) | ✅ **COMPLETED** |
| **Phase 6** | Frontend adaptation to the new domain and APIs | ✅ **COMPLETED** (§2.14) |
| **Phase 7** | Stabilization & Tests | ✅ **COMPLETED** (§2.15) |
| **Phase 8** | AI Readiness | ✅ **COMPLETED** (§2.16) |
| **Phase 9** | Voice Assistant | ✅ **COMPLETED** (§2.17) |

Each phase should be a self-contained, reviewable change with its own migration(s). Do not run ahead.

---

# 9. DO NOT DO YET

Explicitly out of scope until the corresponding phase is reached:

- **No extra AI surface.** Phase 9 added one OpenAI Responses provider and
  interpret/execute only. Do not add LangChain/LangGraph, agents, server STT,
  Whisper, long-term memory, or a second provider without a new instruction.
- **No delete commands in the assistant API.** Voice removal exists only in the editor (§2.19).
- **No unnecessary metadata or taxonomy expansion.** Do not add equipment/movement-pattern/difficulty
  lookup tables, tag systems, or muscle-group taxonomies "while we're here" (§4.8).
- **No exercise media implementation yet.** No images, no video, no thumbnails, no file uploads or
  storage layer.
- **No template-as-workout shortcut.** Do not implement a `is_template` boolean on `Workout`.
- **No DB reset.** Never drop/recreate `backend/gym.db`, and never `alembic downgrade` against it
  (§6, §5.13).
- **No Alembic `PRAGMA foreign_keys=ON`.** Runtime app connections already enable it (§2.15).
  Leave `alembic/env.py` FK-off.
- **No BottomNav microphone, offline voice, WebSockets/SSE, coaching,
  nutrition, wearables, or analytics.** The Phase 9 sheet and voice mode are the voice UI.
- **No RPE/RIR/`set_type` UI, archive/restore UI, pagination.**
- **No broad refactor unrelated to the active phase.** In particular, do **not**:
  migrate models to SQLAlchemy 2.0 `Mapped[]` style, introduce TypeScript, restructure folders,
  or rewrite PRD/architecture wholesale. Note them, leave them.

---

# 10. REPOSITORY-SPECIFIC REFERENCES

## Repository layout (real paths)

```
gym-tracker-app/
├── agents.md                    # agent role boundaries (backend / frontend / refactor).
│                                #   NOTE: lowercase filename, at the repo ROOT (not in docs/).
│                                #   It serves the AGENTS.md convention role.
├── PRD.md                       # original product doc (STALE re: templates — see §2.8)
├── architecture.md              # STALE schema
├── api_contract.md              # current endpoint list + sync rules
├── README.md                    # overview and setup instructions
├── .github/workflows/           # ci.yml (every push), e2e.yml (production, by hand)
├── scripts/                     # deploy.sh, auto-deploy.sh (server), deploy.ps1 (PC),
│                                #   publish-build.sh (GitHub Actions)
├── e2e/                         # Playwright suite
├── docs/
│   ├── AI_HANDOFF.md            # ← this file (durable context)
│   ├── project-status.md        # short current status
│   ├── OFFLINE.md               # offline use and checks
│   ├── VOCE.md                  # voice mode: user guide, limits, test coverage
│   ├── CHANGELOG.md             # changes by date
│   ├── reports/                 # reports, by date
│   └── decision-log.md          # EMPTY
├── backend/
│   ├── .venv/                   # Python venv (git-ignored)
│   ├── gym.db                   # SQLite with REAL DATA (git-ignored) ⚠️
│   ├── gym.db.backup-*          # pre-migration snapshots, REAL DATA (git-ignored) ⚠️
│   ├── .env / .env.example      # .env is git-ignored and present locally
│   ├── pytest.ini / tests/      # Phase 7+8 isolated regression suite (never gym.db)
│   ├── requirements.txt         # includes alembic==1.13.3, pytest, httpx
│   ├── alembic.ini              # Alembic config; sqlalchemy.url intentionally BLANK
│   ├── alembic/
│   │   ├── env.py               # URL from app settings; target_metadata = Base.metadata
│   │   └── versions/
│   │       ├── f3f47238398b_baseline_existing_schema.py   # baseline; downgrade() DROPS ALL ⚠️
│   │       ├── da9c526717c0_exercise_domain_foundation.py # Phase 2
│   │       ├── 88e993067758_set_tracking_domain.py        # Phase 3
│   │       ├── 68505223da63_template_domain.py            # Phase 4
│   │       ├── 0153e917bf85_session_lifecycle.py          # Phase 5
│   │       ├── 49c73a76d1a4_workout_sync_receipts.py      # offline sync
│   │       ├── a7c1d52e9b34_boxing_and_stretching.py      # catalog rows
│   │       └── c4e8b7a15d20_export_tokens.py              # export token; head
│   ├── start.bat                # Windows launcher (kills orphan :8000, alembic upgrade head, venv)
│   ├── Dockerfile / docker-compose.yml   # CMD runs `alembic upgrade head` before uvicorn
│   ├── site_entry.py            # production entrypoint: API + frontend/dist
│   ├── scripts/seed_db.py       # `python -m scripts.seed_db` (requires a migrated schema)
│   └── app/
│       ├── main.py              # app factory; router mounting under /api (NO create_all)
│       ├── core/
│       │   ├── config.py        # pydantic-settings; DATABASE_URL, JWT_*, CORS, OPENAI_*
│       │   ├── utc.py           # UtcDateTime + utc_now / date_midnight_utc / serialize_utc,
│       │   │                    #   InputDate / InputClock (impossible dates → 422)
│       │   ├── database.py      # make_engine + runtime PRAGMA foreign_keys=ON
│       │   ├── dependencies.py  # get_current_user
│       │   ├── exceptions.py    # NotFoundError/ValidationError + global handlers
│       │   ├── response.py      # ok() → {success, data, error}
│       │   └── security.py      # hashing + JWT create/decode
│       ├── auth/                # models(User) schemas service routes
│       ├── exercises/           # models(Exercise, ExerciseTracking, ExerciseSynonym, TrackingType),
│       │                        #   normalization.py, schemas, service (scoping/CRUD/resolver), routes
│       ├── workouts/            # models(Workout, WorkoutExercise, Set, SetType) schemas service routes
│       │                        #   + sync.py (/workouts/sync)
│       ├── templates/           # models(Template, TemplateExercise) schemas service routes
│       ├── commands/            # Phase 8: CreateSession/AddExercise/RecordSet/Finish/StartTemplate
│       │                        #   + execute_command (calls existing services only)
│       ├── assistant/           # Phase 9: interpret/execute above Phase 8 (no ORM writes)
│       ├── export/              # models(ExportToken) schemas service routes (§2.20)
│       └── seed/                # exercises_seed.py (23 globals w/ slug + tracking + aliases)
│                                #   + seeder.py (idempotent, keyed by slug)
└── frontend/
    ├── service-worker.js / pwa-build.js   # generated sw.js for the PWA build
    ├── package.json / vite.config.js / tailwind.config.js / postcss.config.js / jsconfig.json
    ├── index.html               # contains anti-FOUC theme script
    └── src/
        ├── main.jsx / App.jsx
        ├── api/                 # axiosClient.js (envelope unwrap + local copy), auth, exercises,
        │                        #   workouts, templates, sets.js, assistant.js, export.js
        ├── context/             # AuthContext.jsx, ThemeContext.jsx
        ├── routes/              # AppRoutes.jsx, ProtectedRoute.jsx, PublicRoute.jsx
        ├── components/
        │   ├── layout/          # AppShell, Header, BottomNav, SettingsButton, SyncStatus,
        │   │                    #   ExportTokenSection
        │   ├── templates/       # TemplateForm, TemplateExerciseCard
        │   ├── ui/              # AppButton, AppInput, AuthCard, PageContainer, LoadingScreen,
        │   │                    #   StatusView, Modal, Label, ThemeToggle, LanguageSelect
        │   ├── auth/            # LoginForm, RegisterForm
        │   ├── workouts/        # WorkoutList, WorkoutCard, WorkoutForm, ExerciseFieldCard,
        │   │                    #   SetRow, ExercisePicker, CreateExerciseForm, RestTimerBar,
        │   │                    #   RoundTimer, SaveAsTemplateDialog
        │   └── assistant/       # VoiceAssistantSheet (Phase 9), VoiceWorkoutPanel (§2.19)
        ├── pages/               # Home, Login, Register, StartWorkout, WorkoutEditor, WorkoutDetail,
        │                        #   Templates, TemplateDetail, TemplateEditor, NotFound
        ├── hooks/               # see §2.5
        ├── offline/             # IndexedDB store, sync, snapshots (§2.18)
        ├── lib/                 # tracking, history, timers, voice*, i18n + it.js, validators (Zod)
        ├── utils/               # format.js (formatDate, formatWeight, toDateInputValue), storage.js
        └── styles/global.css    # Tailwind + shadcn-style CSS variables
```

## Files to read first, by task

| Task | Start here |
|---|---|
| Migrations (any phase) | `backend/alembic/env.py`, `backend/alembic.ini`, `backend/alembic/versions/`, `backend/app/core/database.py`, `backend/app/core/config.py` |
| Exercise domain (done — Phase 2) | `backend/app/exercises/*` (incl. `normalization.py`), `backend/app/seed/*`, §2.10, §4.5 |
| Phase 3 — Set / tracking (done) | `backend/app/workouts/{models,schemas,service}.py`, §2.11, §4.3/§4.4 |
| Phase 4 — Templates (done) | `backend/app/templates/*`, §2.12, §4.1 / §4.2 (do **not** follow the obsolete template TODOs) |
| Phase 5 — Granular Session/Set APIs (done) | `backend/app/workouts/{service,routes,models,schemas}.py`, §2.13, §4.6 / §4.7 |
| Phase 7 — Tests (done) | `backend/tests/`, `frontend/src/lib/tracking.test.js`, §2.15 |
| Phase 8 — AI Readiness (done) | `app/exercises/service.py::resolve_exercise`, `app/templates/service.py::resolve_template`, `app/workouts/service.py::list_active_workouts`, `app/commands/`, §2.16 |
| Phase 9 — Voice Assistant (done) | `app/assistant/`, `frontend/src/lib/speech.js`, §2.17 |
| Response/error conventions | `backend/app/core/response.py`, `backend/app/core/exceptions.py` |
| Training export | `backend/app/export/`, `frontend/src/components/layout/ExportTokenSection.jsx`, §2.20 |
| Offline sync | `frontend/src/offline/`, `backend/app/workouts/sync.py`, §2.18, `docs/OFFLINE.md` |
| Voice mode | `frontend/src/hooks/useVoiceWorkout.js`, `frontend/src/lib/voice*.js`, §2.19 |
| Frontend API layer | `frontend/src/api/axiosClient.js` |
| Frontend validation | `frontend/src/lib/validators.js` |
| Workout UI | `frontend/src/components/workouts/WorkoutForm.jsx`, `frontend/src/pages/WorkoutEditorPage.jsx` |

## Commands (Windows / PowerShell — this is a Windows dev machine)

### Backend

```powershell
# from backend/
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# apply migrations (REQUIRED before first run and after pulling a new revision;
# the app no longer creates tables itself). No-op when already at head.
.\.venv\Scripts\python.exe -m alembic upgrade head

# run the API (preferred: kills orphan :8000, then runs `alembic upgrade head`, then serves)
.\start.bat

# or manually (does NOT migrate — run alembic upgrade head yourself first)
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

# seed the exercise catalog (idempotent; requires an already-migrated schema)
.\.venv\Scripts\python.exe -m scripts.seed_db

# regression suite (isolated temp SQLite — never gym.db)
.\.venv\Scripts\python.exe -m pytest
```

### Alembic

```powershell
# from backend/ — ALWAYS from backend/, the default SQLite URL is relative
.\.venv\Scripts\python.exe -m alembic current    # revision the local DB is on
.\.venv\Scripts\python.exe -m alembic heads      # latest revision available
.\.venv\Scripts\python.exe -m alembic history    # revision graph
.\.venv\Scripts\python.exe -m alembic check      # fails if models drifted from migrations
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m alembic revision --autogenerate -m "describe the change"

# run a migration against a throwaway DB instead of gym.db (verification only)
.\.venv\Scripts\python.exe -m alembic -x db_url=sqlite:///C:/temp/scratch.db upgrade head
```

- `alembic heads` reports **`c4e8b7a15d20 (head)`**. The graph is linear:
  `f3f47238398b → da9c526717c0 → 88e993067758 → 68505223da63 → 0153e917bf85 → 49c73a76d1a4 →
  a7c1d52e9b34 → c4e8b7a15d20`.
- Alembic reads `DATABASE_URL` through `app/core/config.py` — the same source the app uses.
  `sqlalchemy.url` in `alembic.ini` is blank **on purpose**; do not fill it in.
- ⚠️ **Never run `alembic downgrade` against `gym.db`** — the baseline's `downgrade()` drops every
  table (§5.13). Use the `-x db_url=...` override to test downgrades on a scratch database.
- **Always review autogenerated revisions by hand.** Autogenerate does not infer data backfills, and
  it sorts constraints alphabetically (which is why the baseline's two `workout_exercises` foreign
  keys were manually reordered to match the pre-existing DDL). Phase 2's revision was written
  **entirely by hand** (`alembic revision` without `--autogenerate`) because it needs partial
  indexes, ordered batch rebuilds and explicit backfills; `alembic check` was then used to prove the
  models and the migration agree.
- **Rehearse any data-touching revision on a copy of `gym.db` first** — see §6.

- Swagger UI: `http://localhost:8000/docs` · Health: `http://localhost:8000/api/health`
- **Always use `.venv\Scripts\python.exe`**, not a global `python`/`uvicorn`.
- Known Windows pitfall: `[WinError 10013]` on startup means an orphan process still holds port
  8000 — `start.bat` already kills it.

### Backup the database before migrations

```powershell
# from backend/
Copy-Item gym.db "gym.db.backup-$(Get-Date -Format yyyyMMdd-HHmmss)"
```

These snapshots are git-ignored via `*.db.backup-*` in `backend/.gitignore`. Existing snapshots are
listed in §6; the Phase 5 rollback point is `gym.db.backup-20260906-232829`.

### Inspect the database

```powershell
# from backend/ - schema + row counts
.\.venv\Scripts\python.exe -c "import sqlite3;c=sqlite3.connect('gym.db');print([r[0] for r in c.execute(\"select sql from sqlite_master where type='table'\")]);print([(t,c.execute('select count(*) from '+t).fetchone()[0]) for t in ['users','exercises','workouts','workout_exercises','sets']])"

# current alembic revision recorded in the DB itself
.\.venv\Scripts\python.exe -c "import sqlite3;print(sqlite3.connect('gym.db').execute('select version_num from alembic_version').fetchall())"
```

> PowerShell quoting note: for anything longer, pipe a here-string into
> `.\.venv\Scripts\python.exe -` instead of using `-c`, to avoid quoting errors.

### Frontend

```powershell
# from frontend/
npm install
npm run dev     # http://localhost:5173, host: true (exposed on the LAN for phone testing)
npm test        # Vitest
npm run build
```

- Node.js LTS is installed system-wide via winget (`OpenJS.NodeJS.LTS`). If `npm` is "not
  recognized", the PATH has not been refreshed — open a new terminal.
- **Dev API access:** there is **no `frontend/.env`**, so `VITE_API_BASE_URL` is undefined and
  Axios falls back to `baseURL = '/api'`, which is served by the Vite dev proxy
  (`/api` → `http://localhost:8000`). This is why LAN/phone testing works without adding the phone's
  IP to `CORS_ORIGINS` — requests are same-origin from the browser's point of view. If you set
  `VITE_API_BASE_URL` to an absolute URL, you bypass the proxy and **will** need to extend
  `CORS_ORIGINS` in `backend/.env` (currently `http://localhost:5173` only).

### Getting a bearer token for manual API testing

```powershell
$body = '{"email":"you@example.com","password":"your-password"}'
$r = Invoke-RestMethod -Uri http://localhost:8000/api/auth/login -Method Post -Body $body -ContentType 'application/json'
$token = $r.data.access_token
Invoke-RestMethod -Uri http://localhost:8000/api/workouts -Headers @{ Authorization = "Bearer $token" }
```

## Conventions to preserve

- Modular monolith: one folder per domain, each with `models / schemas / service / routes`.
- `service.py` never imports FastAPI; `routes.py` stays thin.
- Every response goes through the `{success, data, error}` envelope (`core/response.py`).
- Domain errors are raised as `NotFoundError` / `ValidationError` and translated by the global
  handlers in `core/exceptions.py`.
- Cross-user access returns "not found", never "forbidden". Validation errors that could otherwise
  reveal another user's data must be indistinguishable from "unknown id" (see
  `_validate_exercise_ids`, §2.3).
- **Name/alias comparisons always go through `app/exercises/normalization.py`**, and the normalized
  value is persisted rather than computed at query time. Migrations inline a frozen copy of those
  helpers instead of importing them, so a revision keeps producing the values it produced when it
  was written.
- Backend models currently use the **legacy `Column(...)` style** — stay consistent within a phase
  rather than mixing styles.
- **Every schema change ships as an Alembic revision.** Never reintroduce `create_all()`, and never
  hand-edit the database to match a model.
- Frontend is **JavaScript/JSX only**; use the `@/` path alias; keep components mobile-first.
- Per `agents.md` (repo root), backend and frontend changes are separate concerns — avoid touching
  both in one phase unless the phase explicitly requires it (Phase 6).

## Maintaining this document

When a phase completes, update: the project-state banner at the top (phase status and next task),
§2 (implementation state), §3 (schema), §5 (resolved debt — move items out of the list rather than
leaving them "done"), §6 (row counts if they changed), §7 (next phase), and §8 (progress). Record
new architectural decisions in §4 **and** in `docs/decision-log.md`. Keep the implemented/planned
distinction rigorous — it is the main value of this file.

**Do not record commit hashes here.** Git already tracks them, and a hash written into this file is
stale the moment anything is committed. Describe state semantically — by phase, by baseline revision
id, by what was verified — so this document only changes when the *project state* changes, not when
the repository does.

**Last verified:** 2027-01-02, against the code on `main`.
Locked decisions in §4 were **not** touched. Planned phases 1–9 are done.
