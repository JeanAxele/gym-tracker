import type { Page } from '@playwright/test';
import { test, expect, snap } from '../fixtures';
import { addExercise, exerciseCard, fillSet, goOffline, goOnline, startWorkout, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';

const move = (page: Page, where: 'su' | 'giù', name: string) =>
  page.getByRole('button', { name: `Sposta ${where} ${name}`, exact: true });

test('exercises change place, offline too, and every set stays with its exercise', async ({ app: page, context, api }, testInfo) => {
  await waitForSyncIdle(page);
  const name = testName('Order');
  await startWorkout(page, name);
  await expect(page.getByRole('button', { name: 'Riordina' })).toHaveCount(0);
  await addExercise(page, 'Panca piana');
  await fillSet(page, 1, { reps: 10, weight: 60 }, exerciseCard(page, 'Panca piana'));
  await addExercise(page, 'Pressa');
  await fillSet(page, 1, { reps: 12, weight: 120 }, exerciseCard(page, 'Pressa'));
  await waitForSyncIdle(page);

  // Offline: add one more and bring it to the top in the same unsent change.
  await goOffline(context, page);
  await addExercise(page, 'Face pull');
  await fillSet(page, 1, { reps: 15, weight: 20 }, exerciseCard(page, 'Face pull'));
  await page.getByRole('button', { name: 'Riordina' }).tap();
  await expect(move(page, 'su', 'Panca piana')).toBeDisabled();
  await expect(move(page, 'giù', 'Face pull')).toBeDisabled();
  await snap(page, testInfo, 'reorder');
  await move(page, 'su', 'Face pull').tap();
  await move(page, 'su', 'Face pull').tap();
  await expect(move(page, 'su', 'Face pull')).toBeDisabled();
  await page.getByRole('button', { name: 'Fatto' }).tap();
  await goOnline(context, page);
  await waitForSyncIdle(page);

  const server = async () => (await api.findWorkout(name))?.exercises?.map((e) => [e.exercise.name, e.sets[0]?.reps]);
  expect(await server()).toEqual([['Face Pull', 15], ['Bench Press', 10], ['Leg Press', 12]]);

  // The ids still match: editing after the move changes the right exercise, without conflicts.
  await fillSet(page, 1, { reps: 9, weight: 60 }, exerciseCard(page, 'Panca piana'));
  await expect.poll(server).toEqual([['Face Pull', 15], ['Bench Press', 9], ['Leg Press', 12]]);
  await waitForSyncIdle(page);
  await page.reload();
  await expect(page.getByRole('button', { name: /^Togli / }).first()).toHaveAccessibleName('Togli Face pull');
});
