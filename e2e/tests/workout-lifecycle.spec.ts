import { test, expect, snap } from '../fixtures';
import { addExercise, exerciseCard, fillSet, startWorkout, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';

test.describe('workout lifecycle', () => {
  test('add and remove an exercise, rename the workout', async ({ app: page, api }, testInfo) => {
    const name = testName('Pull Day');
    const renamed = `${name} renamed`;
    await waitForSyncIdle(page);
    await startWorkout(page, name);

    await addExercise(page, 'Deadlift');
    await addExercise(page, 'Pull Up');
    await expect(page.getByRole('button', { name: /^Remove (?!set )/ })).toHaveCount(2);

    await page.getByRole('button', { name: 'Remove Deadlift' }).tap();
    await expect(page.getByRole('button', { name: 'Remove Deadlift' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Remove Pull Up' })).toBeVisible();

    await page.getByLabel('Workout name', { exact: true }).fill(renamed);
    await page.getByLabel('Workout name', { exact: true }).blur();
    await page.reload();
    await expect(page.getByLabel('Workout name', { exact: true })).toHaveValue(renamed);
    await snap(page, testInfo, 'renamed-and-trimmed');

    await expect.poll(async () => (await api.findWorkout(renamed))?.exercises?.length, { timeout: 30_000 }).toBe(1);
  });

  test('finished workout appears in history with its sets and can be deleted', async ({ app: page, api }, testInfo) => {
    const name = testName('Leg Day');
    await waitForSyncIdle(page);
    await startWorkout(page, name);
    await addExercise(page, 'Leg Press');
    await fillSet(page, 1, { reps: 12, weight: 120 }, exerciseCard(page, 'Leg Press'));
    await page.getByRole('button', { name: 'Finish Workout' }).tap();

    // detail page: completed, recorded set visible
    await expect(page.getByText('Completed')).toBeVisible();
    await expect(page.getByText('Leg Press')).toBeVisible();
    await snap(page, testInfo, 'detail-completed');

    // history list on home
    await page.getByRole('link', { name: 'Home' }).tap();
    await expect(page).toHaveURL(/\/home$/);
    const card = page.getByRole('link', { name: new RegExp(name) });
    await expect(card).toBeVisible();
    await expect(card.getByText('Active')).toHaveCount(0);
    await snap(page, testInfo, 'history-list');

    // delete from the detail page (confirmation dialog)
    await card.tap();
    await page.getByRole('button', { name: 'Delete', exact: true }).tap();
    await expect(page.getByRole('heading', { name: 'Delete workout?' })).toBeVisible();
    await page.getByRole('button', { name: 'Delete workout' }).tap();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole('link', { name: new RegExp(name) })).toHaveCount(0);

    await waitForSyncIdle(page, 45_000);
    await expect.poll(async () => api.findWorkout(name), { timeout: 30_000 }).toBeUndefined();
  });

  test('cancelling the delete confirmation keeps the workout', async ({ app: page }) => {
    const name = testName('Keep Me');
    await waitForSyncIdle(page);
    await startWorkout(page, name);
    await page.getByRole('button', { name: 'Back' }).tap();
    await expect(page).toHaveURL(/\/workouts\/-?\d+$/);
    await page.getByRole('button', { name: 'Delete', exact: true }).tap();
    await expect(page.getByRole('heading', { name: 'Delete workout?' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).tap();
    await expect(page.getByRole('heading', { name })).toBeVisible();
  });
});
