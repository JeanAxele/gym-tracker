import { beforeEach, describe, expect, it } from 'vitest';
import { acknowledge, mergeRemote, prepareOperation, putRemote } from './workoutStore.js';

const set = (id, reps, extra = {}) => ({ id, reps, weight_kg: 60, set_type: 'working', order_index: 0, ...extra });
const exercise = (id, sets, exerciseId = id) => ({
  id, exercise: { id: exerciseId, primary_tracking_type: 'reps' }, planned_sets: null,
  sets: sets.map((item, order_index) => ({ ...item, order_index })),
});
const workout = (revision, exercises, extra = {}) => ({
  id: 7, name: 'Push', date: '2027-01-01', started_at: 'a', ended_at: null, source_template_id: null, revision,
  exercises: exercises.map((item, order_index) => ({ ...item, order_index })), ...extra,
});
const reps = (row) => row.workout.exercises.map((item) => item.sets.map((one) => one.reps));

describe('the server has something this phone never read', () => {
  let state;
  let row;
  const edit = (change) => {
    change(row.workout);
    row.version = (row.version ?? 0) + 1;
    row.dirty = true;
  };
  const merge = (remote) => mergeRemote(state, 7, prepareOperation(row), remote);

  beforeEach(() => {
    state = { workouts: {} };
    putRemote(state, workout('r1', [exercise(1, [set(11, 5)])]), undefined);
    row = state.workouts[7];
  });

  it('a set said by voice and one typed by hand are both kept', () => {
    edit((w) => w.exercises[0].sets.push(set(-1, 8)));
    expect(merge(workout('r2', [exercise(1, [set(11, 5), set(12, 10)])]))).toBe(true);
    expect(reps(row)).toEqual([[5, 10, 8]]);
    const { body } = prepareOperation(row);
    expect(body.base_revision).toBe('r2');
    expect(body.workout.exercises[0].sets.map((one) => one.id)).toEqual([11, 12, undefined]);
  });

  it('an exercise added by voice is kept before the one added by hand', () => {
    edit((w) => w.exercises.push(exercise(-5, [set(-6, 3)], 9)));
    expect(merge(workout('r2', [exercise(1, [set(11, 5)]), exercise(2, [set(21, 12)])]))).toBe(true);
    expect(reps(row)).toEqual([[5], [12], [3]]);
  });

  it('works with the ids this phone gave before the first sync', () => {
    edit((w) => w.exercises[0].sets.push(set(-1, 8)));
    acknowledge(state, 7, prepareOperation(row), workout('r2', [exercise(1, [set(11, 5), set(12, 8)])]));
    edit((w) => { w.exercises[0].sets[1].reps = 9; });
    expect(merge(workout('r3', [exercise(1, [set(11, 5), set(12, 8), set(13, 10)])]))).toBe(true);
    expect(reps(row)).toEqual([[5, 9, 10]]);
    expect(prepareOperation(row).body.workout.exercises[0].sets.map((one) => one.id)).toEqual([11, 12, 13]);
  });

  it('a set removed by hand stays removed', () => {
    edit((w) => { w.exercises[0].sets = []; });
    expect(merge(workout('r2', [exercise(1, [set(11, 5), set(12, 10)])]))).toBe(true);
    expect(reps(row)).toEqual([[10]]);
  });

  it.each([
    ['a changed set', workout('r2', [exercise(1, [set(11, 6), set(12, 10)])])],
    ['a deleted set', workout('r2', [exercise(1, [set(12, 10)])])],
    ['a deleted exercise', workout('r2', [exercise(2, [set(21, 10)])])],
    ['a new name', workout('r2', [exercise(1, [set(11, 5), set(12, 10)])], { name: 'Pull' })],
    ['a finished workout', workout('r2', [exercise(1, [set(11, 5)])], { ended_at: 'b' })],
    ['another plan', workout('r2', [{ ...exercise(1, [set(11, 5)]), planned_sets: 4 }])],
    ['the revision already tried', workout('r1', [exercise(1, [set(11, 5), set(12, 10)])])],
  ])('still asks for %s, and touches nothing', (_, remote) => {
    edit((w) => w.exercises[0].sets.push(set(-1, 8)));
    const operation = prepareOperation(row);
    const before = structuredClone(row);
    expect(mergeRemote(state, 7, operation, remote)).toBe(false);
    expect(row).toEqual(before);
  });

  it('still asks when the exercise or the workout was removed by hand', () => {
    const remote = workout('r2', [exercise(1, [set(11, 5), set(12, 10)])]);
    edit((w) => { w.exercises = []; });
    expect(merge(remote)).toBe(false);
    row.workout = null;
    delete row.operation;
    expect(merge(remote)).toBe(false);
  });

  it('still asks when this phone has no copy to compare with', () => {
    edit((w) => w.exercises[0].sets.push(set(-1, 8)));
    delete row.base;
    expect(merge(workout('r2', [exercise(1, [set(11, 5), set(12, 10)])]))).toBe(false);
  });
});
