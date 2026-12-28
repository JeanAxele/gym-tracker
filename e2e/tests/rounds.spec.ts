import { test, expect, snap } from '../fixtures';
import { addExercise, exerciseCard, goOffline, goOnline, startWorkout, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';

test('round timer: rounds become sets, early finish, pause and interruption', async ({ app: page, context, api }, testInfo) => {
  await waitForSyncIdle(page);
  const name = testName('Boxing');
  await startWorkout(page, name);
  await addExercise(page, 'Sacco');
  const card = exerciseCard(page, 'Sacco');
  await expect(card.getByLabel('Serie 1 peso (kg)')).toHaveCount(0); // no load on a bag
  await waitForSyncIdle(page);
  await goOffline(context, page);

  await card.getByRole('button', { name: 'Timer a round' }).tap();
  await expect(page.getByLabel('Round', { exact: true })).toHaveValue('3');
  await expect(page.getByLabel('Durata del round')).toHaveValue('180');
  await page.getByLabel('Durata del round').selectOption('15');
  await page.getByLabel('Pausa').selectOption('10');
  await page.getByRole('button', { name: 'Avvia' }).tap();

  const running = page.getByRole('dialog', { name: 'Timer a round in corso' });
  await expect(running).toContainText('Preparati');
  await running.getByRole('button', { name: 'Salta' }).tap();
  await expect(running).toContainText('Round 1 di 3');
  await snap(page, testInfo, 'round');

  for (const button of await running.getByRole('button').all()) {
    const box = (await button.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(360);
  }

  // Paused: the clock stands still.
  await running.getByRole('button', { name: 'Pausa' }).tap();
  const clock = running.getByRole('timer');
  const before = await clock.textContent();
  await page.waitForTimeout(1500);
  await expect(clock).toHaveText(before!);
  await running.getByRole('button', { name: 'Riprendi' }).tap();

  // Round 1 to the bell, round 2 stopped early, round 3 interrupted: two sets.
  await expect(running).toContainText('Poi round 2 di 3', { timeout: 20_000 });
  await running.getByRole('button', { name: 'Salta' }).tap();
  await page.waitForTimeout(4000);
  await running.getByRole('button', { name: 'Round finito' }).tap();
  await running.getByRole('button', { name: 'Salta' }).tap();
  await expect(running).toContainText('Round 3 di 3');
  await running.getByRole('button', { name: 'Interrompi' }).tap();
  await expect(running).toHaveCount(0);
  await expect(page.getByRole('timer', { name: 'Timer di recupero' })).toHaveCount(0);

  await goOnline(context, page);
  await waitForSyncIdle(page);
  const sets = (await api.findWorkout(name))!.exercises![0].sets.map((s) => s.duration_seconds!);
  expect(sets).toHaveLength(2);
  expect(sets[0]).toBe(15);
  expect(sets[1]).toBeGreaterThanOrEqual(3);
  expect(sets[1]).toBeLessThan(8);

  // The choice is remembered for boxing.
  await card.getByRole('button', { name: 'Timer a round' }).tap();
  await expect(page.getByLabel('Durata del round')).toHaveValue('15');
});

test('finishing without a single set asks first', async ({ app: page }) => {
  await waitForSyncIdle(page);
  await startWorkout(page, testName('Nothing done'));
  await addExercise(page, 'Allungamento femorali');
  await page.getByRole('button', { name: 'Fine allenamento' }).tap();
  await expect(page.getByText('Non hai registrato nessuna serie.')).toBeVisible();
  await page.getByRole('button', { name: 'Chiudi lo stesso' }).tap();
  await expect(page.getByText('Concluso')).toBeVisible();
});
