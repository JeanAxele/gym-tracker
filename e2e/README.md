# Gym Tracker E2E agent

Playwright (TypeScript) suite that drives the deployed app like a gym user on a **Galaxy S21**
(360x800, DPR 3, Android Chrome user agent, touch). It never touches `frontend/` or `backend/`.

## Setup

```bash
cd e2e
npm ci
npm run install:browsers
cp .env.example .env   # then fill in the dedicated test account
```

| Variable        | Meaning                                                   |
| --------------- | --------------------------------------------------------- |
| `E2E_EMAIL`     | Dedicated test user. **Never a real account.**            |
| `E2E_PASSWORD`  | Its password.                                             |
| `E2E_BASE_URL`  | Target (default `https://gymtracker.alwaysdata.net`).     |

The account must already exist (the suite never registers users). Missing or wrong credentials
fail the run immediately in `global-setup.ts`.

## Run

```bash
npm test                 # whole suite
npm run test:main        # the full gym-session scenario only
npm run report           # open the HTML report
```

Video, screenshots and a trace are recorded for **every** test (pass or fail) in `test-results/`,
and the HTML report goes to `playwright-report/`.

## Specs

| Spec                      | What it covers                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------- |
| `gym-session.spec.ts`     | Login, start workout, add exercises, log sets, edit weight, delete set, offline, sync, finish |
| `auth.spec.ts`            | Bad password, form validation, password toggle, route guard, session reload, logout       |
| `workout-lifecycle.spec.ts` | Add/remove exercise, rename, history list, delete (and cancel delete)                   |
| `templates.spec.ts`       | Save workout as template, start from it, delete template; missing maximum time, Italian targets |
| `offline-first.spec.ts`   | Whole workout created/finished offline then synced, offline reload, sync indicator, dead connection |
| `exercise-picker.spec.ts` | Search, empty state, "Added" marker, touch target sizes, new exercise found again offline  |
| `typed-input.spec.ts`     | Values typed key by key (km, min/sec), emptied weight, impossible values                  |
| `history.spec.ts`         | Last session, volume and records, online and offline; workouts deleted elsewhere do not count |
| `planned-sets.spec.ts`    | One-tap planned sets, and touching a field never logs one                                  |
| `reorder.spec.ts`         | Moving exercises, offline too, with sets kept in place                                     |
| `rounds.spec.ts`          | Round timer for boxing and stretching, finishing with nothing logged                       |
| `rest-timer.spec.ts`      | Rest countdown: start, reload, end, offline, off, voice                                    |
| `voice-mode.spec.ts`      | Voice plan, log, undo, ignored chatter, finish; losing signal turns voice off              |
| `voice-complete.spec.ts`  | A whole workout and a scheda by voice, from the Home, with one tap; exercise added with its sets, sets without a name |
| `voice-drop.spec.ts`      | Signal lost right after a set by voice: that set and the ones typed by hand are both kept |
| `session-edges.spec.ts`   | Warning when finishing from the detail page, impossible time and year, emptied reps, template name ready at once |
| `language.spec.ts`        | English by default, Italian by choice, voice language kept apart                           |
| `manual-comfort.spec.ts`  | Weight buttons, unusual weight warning, a rest for each exercise                          |
| `export-token.spec.ts`    | Export token: created, shown once, copied, reads the workouts, revoked                    |
| `mobile-layout.spec.ts`   | S21 emulation applied, no horizontal scroll, bottom nav reachable                         |

## Test data hygiene

Everything the suite creates is named `E2E <label> <id>`. After every test, and again before the
run starts, only records whose name begins with `E2E ` are deleted through the API. Anything else
on the account is left alone.

Tests run serially (one worker) because they share one account.

## CI

`.github/workflows/ci.yml` runs this suite on every push and pull request, against a throwaway
server and database. `auto-deploy.sh` requires that check. On `main`, the
frontend build it tested is the one that goes online (`publish` job).

`.github/workflows/e2e.yml` runs it against production, only when started by hand.
It needs the repository secrets `E2E_EMAIL` and `E2E_PASSWORD`. The report and the video/trace folder
are uploaded as artifacts (14 days).
