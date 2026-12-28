// Round timer (boxing, stretching, any exercise measured in time): pure state, no clock.
// The end of each phase is absolute, so a phone that throttles timers catches up exactly.

const KEY = 'gym.rounds.';
export const PREPARE_SECONDS = 10;
const MIN_LOGGED = 3; // less is a mistaken tap, not a round
export const ROUND_OPTIONS = [1, 2, 3, 4, 5, 6, 8, 10, 12];
export const WORK_OPTIONS = [15, 20, 30, 45, 60, 90, 120, 180, 240, 300];
export const PAUSE_OPTIONS = [0, 10, 15, 30, 45, 60, 90, 120];

const DEFAULTS = {
  Boxing: { rounds: 3, work: 180, pause: 60 },
  Stretching: { rounds: 2, work: 30, pause: 10 },
};
const OTHER = { rounds: 3, work: 60, pause: 60 };

export function loadRoundConfig(group) {
  const base = DEFAULTS[group] ?? OTHER;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY + (group ?? 'other')));
    const ok = saved && ROUND_OPTIONS.includes(saved.rounds) && WORK_OPTIONS.includes(saved.work)
      && PAUSE_OPTIONS.includes(saved.pause);
    return ok ? { rounds: saved.rounds, work: saved.work, pause: saved.pause } : base;
  } catch {
    return base;
  }
}

export function saveRoundConfig(group, config) {
  try {
    localStorage.setItem(KEY + (group ?? 'other'), JSON.stringify(config));
  } catch {
    /* used for this time only */
  }
}

export function buildPhases({ rounds, work, pause }) {
  const phases = [{ kind: 'prepare', round: 1, seconds: PREPARE_SECONDS }];
  for (let round = 1; round <= rounds; round += 1) {
    phases.push({ kind: 'work', round, seconds: work });
    if (round < rounds && pause > 0) phases.push({ kind: 'pause', round: round + 1, seconds: pause });
  }
  return phases;
}

export function startRounds(config, now) {
  const phases = buildPhases(config);
  return { phases, rounds: config.rounds, index: 0, endAt: now + phases[0].seconds * 1000, pausedLeft: null };
}

export const isOver = (state) => state.index >= state.phases.length;
export const phaseOf = (state) => state.phases[state.index] ?? null;

export function millisLeft(state, now) {
  if (isOver(state)) return 0;
  return state.pausedLeft ?? Math.max(0, state.endAt - now);
}

/** Move past every phase that has ended. `finished` lists the seconds of each completed round. */
export function advance(state, now) {
  let { index, endAt } = state;
  const finished = [];
  if (state.pausedLeft == null) {
    while (index < state.phases.length && now >= endAt) {
      if (state.phases[index].kind === 'work') finished.push(state.phases[index].seconds);
      index += 1;
      if (index < state.phases.length) endAt += state.phases[index].seconds * 1000;
    }
  }
  return { state: index === state.index ? state : { ...state, index, endAt }, finished };
}

/** End the current phase now. A round stopped early counts for the time actually done. */
export function skip(state, now) {
  const phase = phaseOf(state);
  if (!phase) return { state, finished: [] };
  const done = Math.round(phase.seconds - millisLeft(state, now) / 1000);
  const index = state.index + 1;
  const endAt = now + (state.phases[index]?.seconds ?? 0) * 1000;
  return {
    state: { ...state, index, endAt, pausedLeft: null },
    finished: phase.kind === 'work' && done >= MIN_LOGGED ? [done] : [],
  };
}

export const pause = (state, now) => ({ ...state, pausedLeft: millisLeft(state, now) });
export const resume = (state, now) => ({ ...state, endAt: now + state.pausedLeft, pausedLeft: null });
