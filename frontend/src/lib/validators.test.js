import { describe, expect, it } from 'vitest';

import { personalExerciseSchema, sessionMetaSchema, templateSchema } from './validators.js';

const messages = (targets) => {
  const result = templateSchema.safeParse({
    name: 'Push',
    exercises: [{ exercise_id: 1, target_sets: 3, ...targets }],
  });
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe('template targets', () => {
  it('accepts whole numbers and blank targets', () => {
    expect(messages({ target_sets: '3', target_reps_min: '8', target_reps_max: '12' })).toEqual([]);
    expect(messages({ target_reps_min: '', target_reps_max: '' })).toEqual([]);
  });

  it('explains wrong numbers with the texts of the app, not the English ones of zod', () => {
    expect(messages({ target_sets: '' })).toEqual(['Required']);
    expect(messages({ target_sets: '2.5' })).toEqual(['Must be a whole number']);
    expect(messages({ target_reps_min: '0', target_reps_max: '10' })).toEqual(['Must be > 0']);
    expect(messages({ target_reps_min: '8.5', target_reps_max: '10' })).toEqual(['Must be a whole number']);
  });

  it('stops a typing mistake that would open thousands of rows', () => {
    expect(messages({ target_sets: '99' })).toEqual([]);
    expect(messages({ target_sets: '3000' })).toEqual(['Must be 99 or less']);
  });
});

describe('workout date', () => {
  const error = (date) => sessionMetaSchema.safeParse({ name: 'Push', date }).error?.issues.map((i) => i.message);

  it('refuses the years nobody means, before they reach the sync', () => {
    expect(error('2026-12-31')).toBeUndefined();
    expect(error('')).toEqual(['Date is required']);
    for (const date of ['0026-12-31', '20261-12-31', '2026-02-30']) {
      expect(error(date), date).toEqual(['Invalid date: check the year']);
    }
  });
});

it('a muscle group too long is explained with the texts of the app', () => {
  const error = (muscle_group) => personalExerciseSchema
    .safeParse({ name: 'Curl', primary_tracking_type: 'reps', muscle_group }).error?.issues.map((i) => i.message);
  expect(error('x'.repeat(60))).toBeUndefined();
  expect(error('x'.repeat(61))).toEqual(['Muscle group must be 60 characters or fewer']);
});
