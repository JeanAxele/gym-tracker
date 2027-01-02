# Gym Tracker Status

> Short summary of what works today. Details: [AI_HANDOFF.md](AI_HANDOFF.md).
> Endpoints: [api_contract.md](../api_contract.md). Offline use: [OFFLINE.md](OFFLINE.md). Voice mode: [VOCE.md](VOCE.md).

The planned roadmap (Phases 1–9, `AI_HANDOFF.md` §8) is complete. Later work is unscheduled follow-up.

## Working today

### Backend

* Auth: register, login, current user (JWT)
* Exercises: global catalog, including boxing and stretching, plus personal exercises
* Workouts, sets and templates, always scoped to the owner
* Offline synchronization with revisions and receipts (`POST /api/workouts/sync`)
* Assistant: built-in rules first, OpenAI only as an optional fallback
* Read-only training export (`GET /api/export/workouts`) with its own revocable token
* Alembic migrations, current head `c4e8b7a15d20`

### Frontend

* Workout list, live editor and detail; templates; personal exercises
* One-tap confirmation of planned sets, exercise reordering
* Warning before finishing with unlogged sets, from the editor and from the detail page
* Impossible values (time, distance, weight, reps, year) are explained at once, so they never block the sync
* Rest timer, and round timer for exercises measured in time
* Last session, workout volume and personal records, also offline
* Installable PWA: workouts can be created and edited offline, then synced
* Sets or exercises added on the server meanwhile (for example by voice, just before losing signal) are merged
  with the local ones; any other difference still asks which version to keep
* Export token created, copied, replaced and revoked from Settings
* On a connection that never answers, the app opens at once and falls back to the phone's copy after 3 seconds
* Voice mode from the Home and the workout editor (needs a connection). A set said without the exercise
  name goes to the exercise being done, and the app says its name
* English by default, Italian by choice; the voice language is a separate setting
* Light, dark and system theme

### Tests and deploy

* CI on every push and pull request: backend pytest, frontend Vitest and build, Playwright E2E
* On `main`, once those pass, the `publish` job adds the tested frontend build to the `site-build` branch
* `scripts/auto-deploy.sh` publishes a new `main` commit only when all four checks are green. The server
  downloads that build instead of running npm, and goes back to the previous version if the deploy fails

## Not done

* Voice mode with a real microphone and gym noise still needs a check on the phone (`AI_HANDOFF.md` §2.19)
* Progress charts, pagination, archived-exercise restore, and RPE / RIR / set type in the UI
* Password reset, email verification, token refresh
