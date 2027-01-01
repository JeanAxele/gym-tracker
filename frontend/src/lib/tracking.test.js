import { describe, expect, it } from 'vitest';

import { kmInputToMeters, partsToSeconds } from '@/utils/format.js';
import {
  addMissingRows,
  isUnusualWeight,
  stepWeight,
  emptyDraftRow,
  exerciseDisplayName,
  formatPlannedHint,
  formatSetLine,
  hasPrimaryValue,
  isArchivedExercise,
  lastWeightMap,
  recordedRowFromSet,
  finishWarningText,
  setRowError,
  rowsForWorkoutExercise,
  setWritePayload,
  shouldDeleteSetViaApi,
  shouldPersistSet,
  trackingOf,
} from './tracking.js';

const repsExercise = {
  id: 1,
  name: 'Bench Press',
  primary_tracking_type: 'reps',
  secondary_tracking_types: [],
  is_active: true,
};

const durationExercise = {
  id: 2,
  name: 'Plank',
  primary_tracking_type: 'duration',
  secondary_tracking_types: [],
  is_active: true,
};

describe('draft vs recorded rows', () => {
  it('turns planned_* into drafts without set_id', () => {
    const we = {
      exercise: repsExercise,
      planned_sets: 3,
      planned_reps_min: 8,
      sets: [],
    };
    const rows = rowsForWorkoutExercise(we, 40);
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.set_id === undefined)).toBe(true);
    expect(rows[0].reps).toBe(8);
    expect(rows[0].weight_kg).toBe(40);
    expect(rows.every((row) => !hasPrimaryValue(row, 'reps') || row.reps === 8)).toBe(true);
    expect(rows.every((row) => !shouldDeleteSetViaApi(row))).toBe(true);
  });

  it('keeps persisted set_id and pads remaining planned drafts', () => {
    const we = {
      exercise: repsExercise,
      planned_sets: 3,
      sets: [{ id: 38, order_index: 0, reps: 8, weight_kg: 60 }],
    };
    const rows = rowsForWorkoutExercise(we);
    expect(rows[0].set_id).toBe(38);
    expect(rows[0].clientKey).toBe('set-38');
    expect(rows).toHaveLength(3);
    expect(rows[1].set_id).toBeUndefined();
  });

  it('does not treat an untouched draft as recorded', () => {
    const draft = emptyDraftRow(repsExercise, {}, '');
    expect(hasPrimaryValue(draft, 'reps')).toBe(false);
    expect(shouldPersistSet(draft, trackingOf(repsExercise))).toBe(false);
    expect(setWritePayload(draft, trackingOf(repsExercise))).toEqual({});
  });
});

describe('payloads and conversions', () => {
  it('writes reps and optional weight, and keeps 0 distinct from empty', () => {
    const tracking = trackingOf(repsExercise);
    expect(
      setWritePayload(
        { reps: 8, weight_kg: 0, duration_seconds: '', distance_meters: '' },
        tracking
      )
    ).toEqual({ reps: 8, weight_kg: 0 });
    expect(
      setWritePayload(
        { reps: 8, weight_kg: '', duration_seconds: '', distance_meters: '' },
        tracking
      )
    ).toEqual({ reps: 8 });
  });

  it('sends null for an optional field emptied on a recorded set', () => {
    const tracking = { primary: 'reps', secondaries: ['duration'] };
    expect(
      setWritePayload({ set_id: 5, reps: 8, weight_kg: '', duration_seconds: '' }, tracking, {
        recorded: true,
      })
    ).toEqual({ reps: 8, weight_kg: null, duration_seconds: null });
  });

  it('flags the values the server would reject, and only those', () => {
    const tracking = trackingOf(repsExercise);
    for (const row of [
      { reps: '10.5' }, { reps: '-1' }, { reps: '99999999999' },
      { reps: 8, weight_kg: '-5' }, { reps: 8, weight_kg: '62.555' }, { reps: 8, weight_kg: '10000' },
    ]) {
      expect(setRowError(row, tracking), JSON.stringify(row)).toBeTruthy();
    }
    for (const row of [
      { reps: '', weight_kg: '' }, { reps: '10', weight_kg: '62.5' }, { reps: 1, weight_kg: 0 },
      { reps: 9999, weight_kg: '9999.99' }, { reps: 5, weight_kg: '1.15' }, { reps: 5, weight_kg: '4.35' },
    ]) {
      expect(setRowError(row, tracking), JSON.stringify(row)).toBeNull();
    }
    expect(setRowError({ duration_seconds: 1.5 }, trackingOf(durationExercise))).toBeTruthy();
  });

  it('flags a time or a distance that can only be a typing mistake', () => {
    const time = trackingOf(durationExercise);
    const far = { primary: 'distance', secondaries: [] };
    expect(setRowError({ duration_seconds: 86400 }, time)).toBeNull();
    expect(setRowError({ duration_seconds: 86401 }, time)).toBeTruthy();
    expect(setRowError({ distance_meters: 1000000 }, far)).toBeNull();
    expect(setRowError({ distance_meters: 1000001 }, far)).toBeTruthy();
  });

  it('flags a logged set whose reps were deleted, not old sets saved without them', () => {
    const tracking = trackingOf(repsExercise);
    expect(setRowError({ set_id: 1, filled: true, reps: '', weight_kg: 60 }, tracking)).toBeTruthy();
    expect(setRowError({ set_id: 1, reps: '', weight_kg: 60 }, tracking)).toBeNull();
    expect(setRowError({ filled: true, reps: '' }, tracking)).toBeNull();
  });

  it('tells what finishing now would lose', () => {
    const block = (...rows) => [{ exercise: repsExercise, rows }];
    expect(finishWarningText([])).toBe('You have not logged any sets.');
    expect(finishWarningText(block({ reps: '' }))).toBe('You have not logged any sets.');
    expect(finishWarningText(block({ set_id: 1, reps: 8 }, { reps: 8 }))).toMatch(/^1 planned set/);
    expect(finishWarningText(block({ reps: 8 }, { reps: 8 }))).toMatch(/^2 planned sets/);
    expect(finishWarningText(block({ set_id: 1, reps: 8 }, { reps: '' }))).toBeNull();
  });

  it('converts duration parts to seconds and distance km to meters', () => {
    expect(partsToSeconds(1, 30)).toBe(90);
    expect(kmInputToMeters('1.5')).toBe(1500);
    const tracking = trackingOf(durationExercise);
    expect(
      setWritePayload(
        {
          reps: '',
          weight_kg: '',
          duration_seconds: partsToSeconds(1, 15),
          distance_meters: '',
        },
        tracking
      )
    ).toEqual({ duration_seconds: 75 });
  });

  it('only includes configured tracking fields', () => {
    const payload = setWritePayload(
      {
        reps: 10,
        weight_kg: 20,
        duration_seconds: 30,
        distance_meters: 400,
      },
      trackingOf(repsExercise)
    );
    expect(payload).toEqual({ reps: 10, weight_kg: 20 });
    expect(payload).not.toHaveProperty('duration_seconds');
    expect(payload).not.toHaveProperty('distance_meters');
  });
});

describe('persist / delete guards', () => {
  const tracking = trackingOf(repsExercise);

  it('does not persist a draft without the primary metric', () => {
    expect(
      shouldPersistSet({ weight_kg: 40 }, tracking)
    ).toBe(false);
  });

  it('persists a draft once the primary metric is present', () => {
    expect(shouldPersistSet({ reps: 8, weight_kg: 40 }, tracking)).toBe(true);
  });

  it('deletes via API only when a set_id exists', () => {
    expect(shouldDeleteSetViaApi(emptyDraftRow(repsExercise))).toBe(false);
    expect(shouldDeleteSetViaApi({ set_id: 12 })).toBe(true);
  });
});

describe('formatting and last-weight', () => {
  it('formats planned ranges and last-weight map', () => {
    expect(
      formatPlannedHint({
        planned_sets: 3,
        planned_reps_min: 8,
        planned_reps_max: 10,
      })
    ).toBe('3 sets · 8–10 reps');
    expect(lastWeightMap([{ exercise_id: 1, weight_kg: 0 }])).toEqual({ 1: 0 });
  });

  it('formats historical set 38 without inventing duration', () => {
    const set38 = {
      id: 38,
      reps: 200,
      weight_kg: 96,
      duration_seconds: null,
      distance_meters: null,
    };
    expect(formatSetLine(set38)).toBe('200 reps · 96 kg');
    const row = recordedRowFromSet(set38);
    expect(row.set_id).toBe(38);
    expect(row.duration_seconds).toBe('');
  });

  it('null-safes archived exercise labels', () => {
    expect(exerciseDisplayName(null)).toBe('Unknown exercise');
    expect(isArchivedExercise({ is_active: false })).toBe(true);
    expect(isArchivedExercise({ is_active: true })).toBe(false);
  });
});

describe('weight buttons', () => {
  it('moves by 2.5 kg, or 1 kg for light weights, never below zero', () => {
    expect(stepWeight(60, 1)).toBe(62.5);
    expect(stepWeight('62.5', -1)).toBe(60);
    expect(stepWeight(10, 1)).toBe(12.5);
    expect(stepWeight(10, -1)).toBe(9);
    expect(stepWeight(9, 1)).toBe(10);
    expect(stepWeight('', 1)).toBe(1);
    expect(stepWeight(0.5, -1)).toBe(0);
  });

  it('points out only likely typing mistakes', () => {
    const last = [{ weight_kg: 50 }, { weight_kg: '60.00' }];
    expect(isUnusualWeight(600, last)).toBe(true);
    expect(isUnusualWeight(6, last)).toBe(true);
    for (const fine of [20, 40, 65, 100, '', 0]) expect(isUnusualWeight(fine, last), String(fine)).toBe(false);
    expect(isUnusualWeight(12, [{ weight_kg: 5 }])).toBe(false); // small numbers double easily
    expect(isUnusualWeight(200, undefined)).toBe(false);
  });
});

describe('sets that only the server had', () => {
  const block = (rows, planned_sets = null) => ({ workout_exercise_id: -1, planned_sets, rows });
  const row = (clientKey, set_id) => ({ clientKey, set_id });
  const merge = (blocks, exercises) =>
    addMissingRows(blocks, { exercises }, (item) => item.clientKey === 'free', (exercise) => ({ workout_exercise_id: exercise.id }));
  const ids = (blocks) => blocks.map((item) => item.rows?.map((one) => one.set_id ?? one.clientKey) ?? item.workout_exercise_id);

  it('appear in order, without touching a row being typed', () => {
    const blocks = [block([row('a', -2), row('typing')])];
    expect(ids(merge(blocks, [{ id: -1, sets: [{ id: 12 }, { id: -2 }] }]))).toEqual([[12, -2, 'typing']]);
    expect(ids(merge(blocks, [{ id: -1, sets: [{ id: -2 }, { id: 12 }] }]))).toEqual([[-2, 12, 'typing']]);
  });

  it('take the place of an empty or planned row', () => {
    expect(ids(merge([block([row('free')])], [{ id: -1, sets: [{ id: 12 }] }]))).toEqual([[12]]);
    expect(ids(merge([block([row('a', -2), row('free'), row('free')], 3)], [{ id: -1, sets: [{ id: -2 }, { id: 12 }] }])))
      .toEqual([[-2, 12, 'free']]);
  });

  it('bring along a new exercise, in its place', () => {
    const exercises = [{ id: 5, sets: [] }, { id: -1, sets: [{ id: -2 }] }];
    expect(ids(merge([block([row('a', -2)])], exercises))).toEqual([5, [-2]]);
  });
});
