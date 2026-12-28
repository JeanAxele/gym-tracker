import { test, expect, snap } from '../fixtures';
import {
  addExercise,
  exerciseCard,
  fillSet,
  goOffline,
  goOnline,
  startWorkout,
  syncStatus,
  waitForSyncIdle,
} from '../helpers/app';
import { testName } from '../helpers/env';

// Real gym-user session on a Galaxy S21: log, edit, delete, lose signal, log more, regain signal, finish.
test('gym session: log sets, edit, delete, go offline, sync, finish', async ({ app: page, context, api }, testInfo) => {
  const name = testName('Push Day');
  const bench = 'Panca piana';
  const squat = 'Squat';

  await test.step('start a workout', async () => {
    await waitForSyncIdle(page); // offline data provisioned before we start
    await startWorkout(page, name);
    await snap(page, testInfo, '01-workout-started');
  });

  await test.step('add two exercises', async () => {
    await addExercise(page, bench);
    await addExercise(page, squat);
    await expect(exerciseCard(page, bench)).toBeVisible();
    await expect(exerciseCard(page, squat)).toBeVisible();
    await snap(page, testInfo, '02-exercises-added');
  });

  const benchCard = exerciseCard(page, bench);
  const squatCard = exerciseCard(page, squat);

  await test.step('log three sets on bench press', async () => {
    await fillSet(page, 1, { reps: 10, weight: 60 }, benchCard);
    await benchCard.getByRole('button', { name: 'Aggiungi serie' }).tap();
    await fillSet(page, 2, { reps: 8, weight: 60 }, benchCard);
    await benchCard.getByRole('button', { name: 'Aggiungi serie' }).tap();
    await fillSet(page, 3, { reps: 6, weight: 60 }, benchCard);
    await fillSet(page, 1, { reps: 5, weight: 40 }, squatCard);
    await snap(page, testInfo, '03-sets-logged');
  });

  await test.step('edit a weight (survives a reload)', async () => {
    await fillSet(page, 1, { reps: 10, weight: 65 }, benchCard);
    await page.reload();
    await expect(exerciseCard(page, bench).getByLabel('Serie 1 peso (kg)')).toHaveValue('65');
    await snap(page, testInfo, '04-weight-edited');
  });

  await test.step('delete a set', async () => {
    const card = exerciseCard(page, bench);
    await expect(card.getByLabel('Serie 3 ripetizioni')).toBeVisible();
    await card.getByRole('button', { name: 'Elimina serie 3' }).tap();
    await expect(card.getByLabel('Serie 3 ripetizioni')).toHaveCount(0);
    await expect(card.getByLabel('Serie 2 ripetizioni')).toBeVisible();
    await snap(page, testInfo, '05-set-deleted');
  });

  await test.step('go offline and log two more sets', async () => {
    await waitForSyncIdle(page);
    await goOffline(context, page);
    await expect(syncStatus(page)).toContainText('offline');
    const card = exerciseCard(page, squat);
    await card.getByRole('button', { name: 'Aggiungi serie' }).tap();
    await fillSet(page, 2, { reps: 5, weight: 50 }, card);
    await card.getByRole('button', { name: 'Aggiungi serie' }).tap();
    await fillSet(page, 3, { reps: 5, weight: 55 }, card);
    await expect(syncStatus(page)).toContainText('offline');
    await snap(page, testInfo, '06-offline-sets');
  });

  await test.step('back online: changes sync to the server', async () => {
    await goOnline(context, page);
    await waitForSyncIdle(page, 45_000);
    await snap(page, testInfo, '07-synced');

    await expect
      .poll(async () => (await api.findWorkout(name))?.exercises?.length ?? 0, { timeout: 30_000 })
      .toBe(2);
    const server = await api.findWorkout(name);
    const byName = (n: string) => server?.exercises?.find((e) => e.exercise.name === n);

    const benchSets = byName('Bench Press')?.sets ?? [];
    expect(benchSets.map((s) => [s.reps, s.weight_kg])).toEqual([
      [10, 65],
      [8, 60],
    ]);
    const squatSets = byName('Back Squat')?.sets ?? [];
    expect(squatSets.map((s) => [s.reps, s.weight_kg])).toEqual([
      [5, 40],
      [5, 50],
      [5, 55],
    ]);
  });

  await test.step('finish the workout', async () => {
    await page.getByRole('button', { name: 'Fine allenamento' }).tap();
    await expect(page).toHaveURL(/\/workouts\/-?\d+$/);
    await expect(page.getByRole('heading', { name })).toBeVisible();
    await expect(page.getByText('Concluso')).toBeVisible();
    await snap(page, testInfo, '08-finished');

    await waitForSyncIdle(page, 45_000);
    await expect.poll(async () => (await api.findWorkout(name))?.ended_at ?? null, { timeout: 30_000 }).not.toBeNull();
  });
});
