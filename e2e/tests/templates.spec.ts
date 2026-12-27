import { test, expect, snap } from '../fixtures';
import { addExercise, exerciseCard, fillSet, startWorkout, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';

test.describe('templates', () => {
  test('save a workout as a template, start it again, then delete the template', async ({ app: page, api }, testInfo) => {
    const workoutName = testName('Source');
    const templateName = testName('Template');

    // 1. build a workout with a recorded set (templates use recorded sets only)
    await waitForSyncIdle(page);
    await startWorkout(page, workoutName);
    await addExercise(page, 'Overhead Press');
    await fillSet(page, 1, { reps: 8, weight: 40 }, exerciseCard(page, 'Overhead Press'));
    await waitForSyncIdle(page, 45_000);

    // 2. save as template
    await page.getByRole('button', { name: 'Save as My Template' }).tap();
    await page.getByLabel('Template name').fill(templateName);
    await page.getByRole('button', { name: 'Save template' }).tap();
    await expect(page).toHaveURL(/\/templates\/\d+$/);
    await expect(page.getByRole('heading', { name: templateName })).toBeVisible();
    await expect(page.getByText('My template')).toBeVisible();
    await expect(page.getByText('Overhead Press')).toBeVisible();
    await snap(page, testInfo, 'template-saved');

    // 3. it is listed under Templates
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Templates' }).tap();
    await expect(page.getByText(templateName)).toBeVisible();
    await snap(page, testInfo, 'templates-list');

    // 4. start a workout from it
    await page.getByText(templateName).tap();
    await page.getByRole('button', { name: 'Start' }).tap();
    await expect(page).toHaveURL(/\/workouts\/-?\d+\/edit$/);
    await expect(page.getByRole('button', { name: 'Remove Overhead Press' })).toBeVisible();

    // 5. delete the template (confirmation dialog)
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Templates' }).tap();
    await page.getByText(templateName).tap();
    await page.getByRole('button', { name: 'Delete', exact: true }).tap();
    await expect(page.getByRole('heading', { name: 'Delete template?' })).toBeVisible();
    await page.getByRole('button', { name: 'Delete template' }).tap();
    await expect(page).toHaveURL(/\/templates$/);
    await expect(page.getByText(templateName)).toHaveCount(0);
    expect((await api.listTemplates()).some((t) => t.name === templateName)).toBe(false);
  });
});
