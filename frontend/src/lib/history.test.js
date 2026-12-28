import { describe, expect, it } from 'vitest';
import {
  formatShortSet, formatVolume, lastSession, lastWeight, recordSetId, workoutTotals,
} from './history.js';

const bench = { id: 1, primary_tracking_type: 'reps' };
const plank = { id: 2, primary_tracking_type: 'duration' };
let nextId = 1;
const set = (reps, weight_kg, extra = {}) => ({ id: nextId++, reps, weight_kg, set_type: 'working', ...extra });
const workout = (id, date, ...items) => ({
  id, date, started_at: `${date}T10:00:00Z`,
  exercises: items.map(([exercise, ...sets]) => ({ exercise, sets })),
});

describe('history', () => {
  const old = workout(1, '2026-12-01', [bench, set(10, 60), set(8, 65)]);
  const recent = workout(2, '2026-12-10', [bench, set(12, 40, { set_type: 'warmup' }), set(10, 62.5), set(9, null)]);
  const history = [old, recent];

  it('totals ignore warm-ups, empty exercises and missing weights', () => {
    expect(workoutTotals(recent)).toEqual({ exercises: 1, sets: 2, volume: 625 });
    expect(workoutTotals(workout(9, '2026-12-01', [bench]))).toEqual({ exercises: 0, sets: 0, volume: 0 });
    expect(workoutTotals(null)).toEqual({ exercises: 0, sets: 0, volume: 0 });
  });

  it('finds the previous session, never the current one or a later one', () => {
    const now = workout(3, '2026-12-20', [bench, set(5, 70)]);
    expect(lastSession([...history, now], now, 1).date).toBe('2026-12-10');
    expect(lastSession([...history, now], recent, 1).date).toBe('2026-12-01');
    expect(lastSession(history, old, 1)).toBeNull();
    expect(lastSession(history, now, 2)).toBeNull();
    expect(lastWeight(history, now, 1)).toBe(62.5);
    expect(lastWeight(history, now, 2)).toBeNull();
  });

  it('marks a record only when it beats every earlier workout', () => {
    const now = (...sets) => workout(3, '2026-12-20', [bench, ...sets]);
    const heavier = now(set(8, 65), set(5, 67.5));
    expect(recordSetId(history, heavier, heavier.exercises[0])).toBe(heavier.exercises[0].sets[1].id);
    const same = now(set(12, 65));
    expect(recordSetId(history, same, same.exercises[0])).toBeNull();
    expect(recordSetId([], heavier, heavier.exercises[0])).toBeNull(); // first time ever
    const warmup = now(set(1, 100, { set_type: 'warmup' }), set(8, 60));
    expect(recordSetId(history, warmup, warmup.exercises[0])).toBeNull();
  });

  it('uses time for exercises without a load', () => {
    const hold = (id, date, seconds) =>
      workout(id, date, [plank, { id: id * 100, duration_seconds: seconds, weight_kg: null }]);
    const now = hold(3, '2026-12-20', 95);
    expect(recordSetId([hold(1, '2026-12-01', 90)], now, now.exercises[0])).toBe(300);
    expect(recordSetId([hold(1, '2026-12-01', 95)], now, now.exercises[0])).toBeNull();
  });

  it('formats sets and volume', () => {
    expect(formatShortSet({ reps: 10, weight_kg: 62.5 })).toBe('10×62.5 kg');
    expect(formatShortSet({ reps: 10, weight_kg: 0 })).toBe('10');
    expect(formatShortSet({ duration_seconds: 90 })).toBe('1m 30s');
    expect(formatVolume(1620)).toBe('1.620 kg');
  });
});
