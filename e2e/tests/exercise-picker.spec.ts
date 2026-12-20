import { test, expect, snap } from '../fixtures';
import { addExercise, startWorkout, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';

test.describe('exercise picker', () => {
  test('search filters the list, empty search explains itself, picked exercise is marked', async ({ app: page }, testInfo) => {
    await waitForSyncIdle(page);
    await startWorkout(page, testName('Picker'));
    await page.getByRole('button', { name: 'Add exercise' }).tap();

    const search = page.getByLabel('Search exercises');
    await expect(search).toBeFocused();
    const all = page.locator('ul li button');
    await expect(all.first()).toBeVisible();
    const total = await all.count();
    expect(total).toBeGreaterThan(5);

    await search.fill('squat');
    await expect(page.getByRole('button', { name: /^Back Squat/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Bench Press/ })).toHaveCount(0);
    expect(await all.count()).toBeLessThan(total);
    await snap(page, testInfo, 'picker-filtered');

    await search.fill('zzzz-no-such-exercise');
    await expect(page.getByText(/No exercises match/)).toBeVisible();
    await snap(page, testInfo, 'picker-empty');

    await search.fill('Bench');
    await page.getByRole('button', { name: /^Bench Press/ }).first().tap();
    await expect(page.getByRole('button', { name: 'Remove Bench Press' })).toBeVisible();

    // reopen: already-added exercise is flagged
    await page.getByRole('button', { name: 'Add exercise' }).tap();
    await page.getByLabel('Search exercises').fill('Bench');
    await expect(page.getByRole('button', { name: /^Bench Press/ }).first().getByText('Added')).toBeVisible();
  });

  test('every set field is a comfortable touch target', async ({ app: page }) => {
    await waitForSyncIdle(page);
    await startWorkout(page, testName('Touch'));
    await addExercise(page, 'Bench Press');
    for (const label of ['Set 1 reps', 'Set 1 weight (kg)', 'Remove set 1']) {
      const box = await page.getByLabel(label).boundingBox();
      expect(box, label).not.toBeNull();
      expect(box!.height, `${label} height`).toBeGreaterThanOrEqual(40);
      expect(box!.width, `${label} width`).toBeGreaterThanOrEqual(30);
    }
  });
});
