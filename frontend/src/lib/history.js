// Training history, computed from the workouts already stored on the phone, so it
// works offline. Warm-up sets never count.

import { localeTag } from '@/lib/i18n.js';
import { formatDistance, formatDuration } from '@/utils/format.js';
import { trackingOf } from '@/lib/tracking.js';

const PRIMARY = { reps: 'reps', duration: 'duration_seconds', distance: 'distance_meters' };
const workSets = (item) => (item?.sets || []).filter((set) => set.set_type !== 'warmup');
const weightOf = (set) => Number(set.weight_kg) || 0;

export function workoutTotals(workout) {
  const exercises = (workout?.exercises || []).filter((item) => workSets(item).length > 0);
  const sets = exercises.flatMap(workSets);
  const volume = sets.reduce((sum, set) => sum + (Number(set.reps) || 0) * weightOf(set), 0);
  return { exercises: exercises.length, sets: sets.length, volume: Math.round(volume) };
}

const position = (workout) => `${workout.date} ${workout.started_at || workout.created_at || ''}`;

// Sets of one exercise in every workout before `current`, most recent first.
function earlier(history, current, exerciseId) {
  return history
    .filter((workout) => workout.id !== current.id && position(workout) < position(current))
    .sort((a, b) => position(b).localeCompare(position(a)))
    .map((workout) => ({
      date: workout.date,
      sets: (workout.exercises || []).filter((item) => item.exercise.id === exerciseId).flatMap(workSets),
    }))
    .filter((session) => session.sets.length > 0);
}

export const lastSession = (history, current, exerciseId) =>
  earlier(history, current, exerciseId)[0] ?? null;

export function lastWeight(history, current, exerciseId) {
  for (const session of earlier(history, current, exerciseId)) {
    const set = session.sets.findLast((item) => item.weight_kg != null);
    if (set) return Number(set.weight_kg);
  }
  return null;
}

// Id of the set that beats every earlier workout: the heaviest one, or the best
// reps / time / distance when the exercise has never been loaded. Null the first time.
export function recordSetId(history, current, item) {
  const before = earlier(history, current, item.exercise.id).flatMap((session) => session.sets);
  const now = workSets(item);
  if (!before.length || !now.length) return null;
  const primary = PRIMARY[trackingOf(item.exercise).primary];
  const loaded = before.some(weightOf);
  if (!loaded && now.some(weightOf)) return null; // nothing comparable yet
  const value = loaded ? weightOf : (set) => Number(set[primary]) || 0;
  const best = now.reduce((a, b) => (value(b) > value(a) ? b : a));
  return value(best) > Math.max(...before.map(value)) ? best.id : null;
}

export function formatShortSet(set) {
  const metric =
    set.reps != null ? String(set.reps)
      : set.duration_seconds != null ? formatDuration(set.duration_seconds)
        : formatDistance(set.distance_meters);
  return set.weight_kg != null && weightOf(set) > 0 ? `${metric}×${weightOf(set)} kg` : metric;
}

export const formatVolume = (kg) => `${kg.toLocaleString(localeTag(), { useGrouping: 'always' })} kg`;
