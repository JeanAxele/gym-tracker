import { t } from '@/lib/i18n.js';
import { exerciseNameLabel } from '@/lib/exerciseNames.js';
import { formatDistance, formatDuration } from '@/utils/format.js';

export const TRACKING_TYPES = ['reps', 'duration', 'distance'];

// Rounds and stretches have no load: a kg field would only be in the way.
const NO_WEIGHT_GROUPS = ['Boxing', 'Stretching'];

export function trackingOf(exercise) {
  return {
    primary: exercise?.primary_tracking_type || 'reps',
    secondaries: exercise?.secondary_tracking_types || [],
    ...(NO_WEIGHT_GROUPS.includes(exercise?.muscle_group) && { noWeight: true }),
  };
}

export function showsField(tracking, field) {
  if (field === 'weight_kg') return !tracking.noWeight;
  return (
    tracking.primary === field || tracking.secondaries.includes(field)
  );
}

export function hasPrimaryValue(row, primary) {
  if (primary === 'reps') return Number(row.reps) > 0;
  if (primary === 'duration') return Number(row.duration_seconds) > 0;
  if (primary === 'distance') return Number(row.distance_meters) > 0;
  return false;
}

export function shouldPersistSet(row, tracking) {
  const primaryOk = hasPrimaryValue(row, tracking.primary);
  if (!row.set_id && !primaryOk) return false;
  if (primaryOk) return true;
  return row.weight_kg !== '' && row.weight_kg != null;
}

export function shouldDeleteSetViaApi(row) {
  return Boolean(row.set_id);
}

export function exerciseDisplayName(exercise) {
  return exerciseNameLabel(exercise?.name) || t('Unknown exercise');
}

export function isArchivedExercise(exercise) {
  return exercise?.is_active === false;
}

// The value that makes it a set was deleted after logging it (`filled`, see the editor).
// The server keeps the old one, so say it instead of quietly showing it again later.
export function isEmptiedSet(row, tracking) {
  return Boolean(row.set_id && row.filled) && !hasPrimaryValue(row, tracking.primary);
}

// Same limits as the backend, or stricter. Checked here because a value the server rejects would
// be accepted locally and then block the sync of the whole workout.
export function setRowError(row, tracking) {
  const has = (value) => value !== '' && value != null;
  if (isEmptiedSet(row, tracking)) return t('Enter a value or delete the set.');
  if (showsField(tracking, 'reps') && has(row.reps)) {
    const reps = Number(row.reps);
    if (!Number.isInteger(reps) || reps < 1 || reps > 9999) {
      return t('Reps must be a whole number from 1 to 9999.');
    }
  }
  if (showsField(tracking, 'duration') && has(row.duration_seconds)
      && !Number.isInteger(Number(row.duration_seconds))) {
    return t('Time must be in whole seconds.');
  }
  if (showsField(tracking, 'duration') && Number(row.duration_seconds) > 86400) {
    return t('Time must be 24 hours or less.');
  }
  if (showsField(tracking, 'distance') && Number(row.distance_meters) > 1000000) {
    return t('Distance must be 1000 km or less.');
  }
  if (has(row.weight_kg)) {
    const weight = Number(row.weight_kg);
    if (!(weight >= 0 && weight < 10000) || Number(weight.toFixed(2)) !== weight) {
      return t('Weight must be from 0 to 9999.99 kg, with up to 2 decimals.');
    }
  }
  return null;
}

/** One tap of − or +: whole kilos for light dumbbells, 2.5 kg from 10 kg up. */
export function stepWeight(value, direction) {
  const weight = Number(value) || 0;
  const step = weight < 10 || (weight === 10 && direction < 0) ? 1 : 2.5;
  return Math.max(0, Number((weight + direction * step).toFixed(2)));
}

/** Probably a typing mistake (600 or 6 instead of 60), compared with the last workout. */
export function isUnusualWeight(value, lastSets) {
  const weight = Number(value);
  const before = Math.max(0, ...(lastSets || []).map((set) => Number(set.weight_kg) || 0));
  if (!weight || !before) return false;
  return (weight >= before * 2 && weight - before >= 20) || (before >= 20 && weight <= before / 5);
}

// `recorded`: the Set already exists, so an emptied optional field must be sent as
// null. Leaving it out would keep the old value.
export function setWritePayload(row, tracking, { recorded = false } = {}) {
  const payload = {};
  if (recorded) {
    const fields = { reps: 'reps', duration: 'duration_seconds', distance: 'distance_meters' };
    for (const type of tracking.secondaries) payload[fields[type]] = null;
    payload.weight_kg = null;
  }
  const applyMetric = (type) => {
    if (type === 'reps' && row.reps !== '' && row.reps != null) {
      payload.reps = Number(row.reps);
    }
    if (
      type === 'duration' &&
      row.duration_seconds !== '' &&
      row.duration_seconds != null
    ) {
      payload.duration_seconds = Number(row.duration_seconds);
    }
    if (
      type === 'distance' &&
      row.distance_meters !== '' &&
      row.distance_meters != null
    ) {
      payload.distance_meters = Number(row.distance_meters);
    }
  };

  applyMetric(tracking.primary);
  for (const secondary of tracking.secondaries) applyMetric(secondary);

  if (row.weight_kg !== '' && row.weight_kg != null) {
    payload.weight_kg = Number(row.weight_kg);
  }
  return payload;
}

function newClientKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `row-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function emptyDraftRow(exercise, planned = {}, lastWeightKg) {
  const primary = trackingOf(exercise).primary;
  return {
    clientKey: newClientKey(),
    set_id: undefined,
    reps: primary === 'reps' ? planned.planned_reps_min ?? '' : '',
    weight_kg: lastWeightKg ?? '',
    duration_seconds:
      primary === 'duration' ? planned.planned_duration_seconds_min ?? '' : '',
    distance_meters:
      primary === 'distance' ? planned.planned_distance_meters_min ?? '' : '',
  };
}

export function recordedRowFromSet(set) {
  return {
    clientKey: `set-${set.id}`,
    set_id: set.id,
    reps: set.reps ?? '',
    weight_kg: set.weight_kg ?? '',
    duration_seconds: set.duration_seconds ?? '',
    distance_meters: set.distance_meters ?? '',
  };
}

export function rowsForWorkoutExercise(we, lastWeightKg) {
  const recorded = [...(we.sets || [])]
    .sort((a, b) => a.order_index - b.order_index)
    .map(recordedRowFromSet);
  const plannedCount = we.planned_sets > 0 ? we.planned_sets : 0;
  const draftsNeeded =
    recorded.length === 0
      ? Math.max(plannedCount, 1)
      : Math.max(0, plannedCount - recorded.length);
  const drafts = Array.from({ length: draftsNeeded }, () =>
    emptyDraftRow(we.exercise, we, lastWeightKg)
  );
  return [...recorded, ...drafts];
}

/** Editor blocks plus what only `workout` has with a server id. Rows being typed stay as they are. */
export function addMissingRows(blocks, workout, isFree, buildBlock) {
  const result = [...blocks];
  workout.exercises.forEach((exercise, index) => {
    const at = result.findIndex((block) => block.workout_exercise_id === exercise.id);
    if (at < 0) {
      if (exercise.id > 0) result.splice(index, 0, buildBlock(exercise));
      return;
    }
    let rows = result[at].rows;
    exercise.sets.forEach((set, position) => {
      if (!(set.id > 0) || rows.some((row) => row.set_id === set.id)) return;
      const before = exercise.sets[position - 1]?.id;
      const next = rows.findIndex((row) => row.set_id === before) + 1;
      rows = before ? rows.toSpliced(next || rows.length, 0, recordedRowFromSet(set)) : [recordedRowFromSet(set), ...rows];
      // It takes the place of a planned set, or of the empty row of a new exercise.
      const free = rows.findIndex(isFree);
      if (free >= 0 && (rows.length === 2 || rows.length > result[at].planned_sets)) rows = rows.toSpliced(free, 1);
    });
    result[at] = { ...result[at], rows };
  });
  return result;
}

/** What would be lost by finishing now, or null. `items`: [{ exercise, rows }]. */
export function finishWarningText(items) {
  const rows = items.flatMap(({ exercise, rows: list }) =>
    list.map((row) => ({ row, primary: trackingOf(exercise).primary }))
  );
  const missing = rows.filter(({ row, primary }) => !row.set_id && hasPrimaryValue(row, primary)).length;
  if (missing === 1) return t('1 planned set has no check mark and will not be saved.');
  if (missing) return t('{n} planned sets have no check mark and will not be saved.', { n: missing });
  return rows.some(({ row }) => row.set_id) ? null : t('You have not logged any sets.');
}

function rangeText(min, max, format) {
  if (min == null && max == null) return '';
  if (min === max || max == null) return format(min);
  if (min == null) return format(max);
  return `${format(min)}–${format(max)}`;
}

export function formatPlannedHint(we) {
  if (!we) return '';
  const parts = [];
  if (we.planned_sets) parts.push(`${we.planned_sets} ${we.planned_sets === 1 ? t('set') : t('sets')}`);
  const reps = rangeText(
    we.planned_reps_min,
    we.planned_reps_max,
    String
  );
  const duration = rangeText(
    we.planned_duration_seconds_min,
    we.planned_duration_seconds_max,
    formatDuration
  );
  const distance = rangeText(
    we.planned_distance_meters_min,
    we.planned_distance_meters_max,
    formatDistance
  );
  if (reps) parts.push(`${reps} ${t('reps|short')}`);
  if (duration) parts.push(duration);
  if (distance) parts.push(distance);
  return parts.join(' · ');
}

export function formatSetLine(set) {
  const bits = [];
  if (set.reps != null) bits.push(`${set.reps} ${t('reps|short')}`);
  if (set.duration_seconds != null) bits.push(formatDuration(set.duration_seconds));
  if (set.distance_meters != null) bits.push(formatDistance(set.distance_meters));
  if (set.weight_kg != null) bits.push(`${set.weight_kg} kg`);
  return bits.filter(Boolean).join(' · ') || t('Logged');
}

export function lastWeightMap(rows = []) {
  const map = {};
  for (const row of rows) {
    map[row.exercise_id] = row.weight_kg;
  }
  return map;
}
