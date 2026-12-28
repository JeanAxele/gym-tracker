// Rest countdown between sets. Works from an absolute end time, so it stays right when
// the phone throttles timers, the screen locks or the page is reloaded.

const LENGTH_KEY = 'gym.rest-seconds';
const OWN_KEY = 'gym.rest-by-exercise'; // { [exerciseId]: seconds }, only where it differs
const RUNNING_KEY = 'gym.rest-running';
export const REST_OPTIONS = [0, 45, 60, 90, 120, 180, 240]; // 0 = off
const DEFAULT_SECONDS = 90;

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* the timer still works for this page */
  }
}

export function getRestSeconds() {
  const raw = read(LENGTH_KEY);
  const value = Number(raw);
  return raw != null && Number.isInteger(value) && value >= 0 && value <= 3600 ? value : DEFAULT_SECONDS;
}

export const setRestSeconds = (seconds) => write(LENGTH_KEY, String(seconds));

export function getOwnRests() {
  try {
    const saved = JSON.parse(read(OWN_KEY)) || {};
    return Object.fromEntries(Object.entries(saved)
      .filter(([, seconds]) => Number.isInteger(seconds) && seconds >= 0 && seconds <= 3600));
  } catch {
    return {};
  }
}

/** `null` goes back to the general rest. Returns the new list. */
export function setOwnRest(exerciseId, seconds) {
  const { [exerciseId]: _, ...others } = getOwnRests();
  const next = seconds == null ? others : { ...others, [exerciseId]: seconds };
  write(OWN_KEY, JSON.stringify(next));
  return next;
}

export function loadRunning(workoutId, now = Date.now()) {
  try {
    const saved = JSON.parse(read(RUNNING_KEY));
    return saved?.workoutId === String(workoutId) && saved.endAt > now ? saved.endAt : null;
  } catch {
    return null;
  }
}

export const saveRunning = (workoutId, endAt) =>
  write(RUNNING_KEY, endAt == null ? null : JSON.stringify({ workoutId: String(workoutId), endAt }));

export const secondsLeft = (endAt, now = Date.now()) => Math.max(0, Math.ceil((endAt - now) / 1000));

export function formatClock(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
