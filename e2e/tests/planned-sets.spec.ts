import type { Page } from '@playwright/test';
import { test, expect, snap } from '../fixtures';
import { addExercise, fillSet, startWorkout, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';

const done = (page: Page, set: number) => page.getByRole('button', { name: `Set ${set} done`, exact: true });

/** A workout started from a template with three planned sets of 8 at 40 kg. */
async function startFromTemplate(page: Page, name: string) {
  await waitForSyncIdle(page);
  await startWorkout(page, testName('Plan source'));
  await addExercise(page, 'Overhead Press');
  for (const set of [1, 2, 3]) {
    if (set > 1) await page.getByRole('button', { name: 'Add set' }).tap();
    await fillSet(page, set, { reps: 8, weight: 40 });
  }
  await waitForSyncIdle(page);
  await page.getByRole('button', { name: 'Save as My Template' }).tap();
  await page.getByLabel('Template name').fill(name);
  await page.getByRole('button', { name: 'Save template' }).tap();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await page.getByRole('button', { name: 'Start' }).tap();
  await expect(page.getByLabel('Set 3 reps')).toHaveValue('8');
  await expect(page.getByLabel('Set 1 weight (kg)')).toHaveValue('40');
}

test('a planned set is logged with one tap, never by just touching a field', async ({ app: page, api }, testInfo) => {
  const name = testName('Plan');
  await startFromTemplate(page, name);
  const sets = async () => (await api.findWorkout(name))?.exercises?.[0]?.sets.map((s) => [s.reps, s.weight_kg]);
  await waitForSyncIdle(page);

  // Looking is not doing.
  await page.getByLabel('Set 1 reps').tap();
  await page.getByLabel('Set 1 reps').blur();
  await page.waitForTimeout(1500);
  await waitForSyncIdle(page);
  expect(await sets()).toEqual([]);
  await expect(page.getByRole('timer')).toHaveCount(0);

  await expect(done(page, 1)).toHaveAttribute('aria-pressed', 'false');
  await done(page, 1).dblclick(); // a nervous double tap still logs one set
  await expect(done(page, 1)).toHaveAttribute('aria-pressed', 'true');
  await expect(done(page, 2)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('timer')).toBeVisible();
  await expect.poll(sets).toEqual([[8, 40]]);
  await snap(page, testInfo, 'one-tap-set');

  // Typing still logs by itself; the untouched third set is not saved.
  await page.getByLabel('Set 2 reps').fill('7');
  await page.getByLabel('Set 2 reps').blur();
  await expect(done(page, 2)).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Finish Workout' }).tap();
  await expect(page.getByText('Completed')).toBeVisible();
  await expect.poll(sets).toEqual([[8, 40], [7, 40]]);
});

test('an empty set cannot be confirmed', async ({ app: page }) => {
  await waitForSyncIdle(page);
  await startWorkout(page, testName('Empty'));
  await addExercise(page, 'Bench Press');
  await expect(done(page, 1)).toBeDisabled();
  await page.getByLabel('Set 1 reps').fill('10');
  await expect(done(page, 1)).toHaveAttribute('aria-pressed', 'true');
});
