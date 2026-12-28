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
    await addExercise(page, 'Lento avanti');
    await fillSet(page, 1, { reps: 8, weight: 40 }, exerciseCard(page, 'Lento avanti'));
    await waitForSyncIdle(page, 45_000);

    // 2. save as template
    await page.getByRole('button', { name: 'Salva come scheda' }).tap();
    await page.getByLabel('Nome della scheda').fill(templateName);
    await page.getByRole('button', { name: 'Salva scheda' }).tap();
    await expect(page).toHaveURL(/\/templates\/\d+$/);
    await expect(page.getByRole('heading', { name: templateName })).toBeVisible();
    await expect(page.getByText('Mia scheda')).toBeVisible();
    await expect(page.getByText('Lento avanti')).toBeVisible();
    await snap(page, testInfo, 'template-saved');

    // 3. it is listed under Templates
    await page.getByRole('navigation', { name: 'Menu principale' }).getByRole('link', { name: 'Schede' }).tap();
    await expect(page.getByText(templateName)).toBeVisible();
    await snap(page, testInfo, 'templates-list');

    // 4. start a workout from it
    await page.getByText(templateName).tap();
    await page.getByRole('button', { name: 'Inizia' }).tap();
    await expect(page).toHaveURL(/\/workouts\/-?\d+\/edit$/);
    await expect(page.getByRole('button', { name: 'Togli Lento avanti' })).toBeVisible();

    // 5. delete the template (confirmation dialog)
    await page.getByRole('navigation', { name: 'Menu principale' }).getByRole('link', { name: 'Schede' }).tap();
    await page.getByText(templateName).tap();
    await page.getByRole('button', { name: 'Elimina', exact: true }).tap();
    await expect(page.getByRole('heading', { name: 'Eliminare la scheda?' })).toBeVisible();
    await page.getByRole('button', { name: 'Elimina scheda' }).tap();
    await expect(page).toHaveURL(/\/templates$/);
    await expect(page.getByText(templateName)).toHaveCount(0);
    expect((await api.listTemplates()).some((t) => t.name === templateName)).toBe(false);
  });
});
