import { test, expect, snap } from '../fixtures';
import { addExercise, exerciseCard, fillSet, startWorkout, syncStatus, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';

test.describe('workout lifecycle', () => {
  test('add and remove an exercise, rename the workout', async ({ app: page, api }, testInfo) => {
    const name = testName('Pull Day');
    const renamed = `${name} renamed`;
    await waitForSyncIdle(page);
    await startWorkout(page, name);

    await addExercise(page, 'Stacco da terra');
    await addExercise(page, 'Trazioni');
    await expect(page.getByRole('button', { name: /^Togli / })).toHaveCount(2);

    await page.getByRole('button', { name: 'Togli Stacco da terra' }).tap();
    await expect(page.getByRole('button', { name: 'Togli Stacco da terra' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Togli Trazioni' })).toBeVisible();

    await page.getByLabel('Nome allenamento', { exact: true }).fill(renamed);
    await page.getByLabel('Nome allenamento', { exact: true }).blur();
    await expect.poll(async () => Boolean(await api.findWorkout(renamed))).toBe(true);
    await page.reload();
    await expect(page.getByLabel('Nome allenamento', { exact: true })).toHaveValue(renamed);
    await snap(page, testInfo, 'renamed-and-trimmed');

    await expect.poll(async () => (await api.findWorkout(renamed))?.exercises?.length, { timeout: 30_000 }).toBe(1);
  });

  test('finished workout appears in history with its sets and can be deleted', async ({ app: page, api }, testInfo) => {
    const name = testName('Gambe');
    await waitForSyncIdle(page);
    await startWorkout(page, name);
    await addExercise(page, 'Pressa');
    await fillSet(page, 1, { reps: 12, weight: 120 }, exerciseCard(page, 'Pressa'));
    await page.getByRole('button', { name: 'Fine allenamento' }).tap();

    // detail page: completed, recorded set visible
    await expect(page.getByText('Concluso')).toBeVisible();
    await expect(page.getByText('Pressa')).toBeVisible();
    await snap(page, testInfo, 'detail-completed');

    // history list on home
    await page.getByRole('link', { name: 'Home' }).tap();
    await expect(page).toHaveURL(/\/home$/);
    const card = page.getByRole('link', { name: new RegExp(name) });
    await expect(card).toBeVisible();
    await expect(card.getByText('In corso')).toHaveCount(0);
    await snap(page, testInfo, 'history-list');

    // delete from the detail page (confirmation dialog)
    await card.tap();
    await page.getByRole('button', { name: 'Elimina', exact: true }).tap();
    await expect(page.getByRole('heading', { name: 'Eliminare l’allenamento?' })).toBeVisible();
    await page.getByRole('button', { name: 'Elimina allenamento' }).tap();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole('link', { name: new RegExp(name) })).toHaveCount(0);

    await waitForSyncIdle(page, 45_000);
    await expect.poll(async () => api.findWorkout(name), { timeout: 30_000 }).toBeUndefined();
  });

  test('cancelling the delete confirmation keeps the workout', async ({ app: page }) => {
    const name = testName('Keep Me');
    await waitForSyncIdle(page);
    await startWorkout(page, name);
    await page.getByRole('button', { name: 'Indietro' }).tap();
    await expect(page).toHaveURL(/\/workouts\/-?\d+$/);
    await page.getByRole('button', { name: 'Elimina', exact: true }).tap();
    await expect(page.getByRole('heading', { name: 'Eliminare l’allenamento?' })).toBeVisible();
    await page.getByRole('button', { name: 'Annulla' }).tap();
    await expect(page.getByRole('heading', { name })).toBeVisible();
  });
});

test('the last weight is suggested as soon as an exercise is added', async ({ app: page }) => {
  await waitForSyncIdle(page);
  await startWorkout(page, testName('Ultima volta'));
  await addExercise(page, 'Face pull');
  await fillSet(page, 1, { reps: 12, weight: 27.5 });
  await page.getByRole('button', { name: 'Fine allenamento' }).tap();
  await expect(page.getByText('Concluso')).toBeVisible();
  await waitForSyncIdle(page);

  await startWorkout(page, testName('This time'));
  await waitForSyncIdle(page);
  await addExercise(page, 'Face pull');
  await expect(page.getByLabel('Serie 1 peso (kg)')).toHaveValue('27.5');
  await expect(page.getByLabel('Serie 1 ripetizioni')).toHaveValue('');
});

test.describe('workout name and date', () => {
  const nameField = (page: import('@playwright/test').Page) => page.getByLabel('Nome allenamento', { exact: true });

  test('renaming back to the previous name is saved', async ({ app: page, api }) => {
    await waitForSyncIdle(page);
    const first = testName('First name');
    await startWorkout(page, first);
    for (const name of [`${first} B`, first]) {
      await nameField(page).fill(name);
      await nameField(page).blur();
      await expect.poll(async () => Boolean(await api.findWorkout(name))).toBe(true);
    }
  });

  test('a name is saved while typing, without leaving the field', async ({ app: page, api }) => {
    await waitForSyncIdle(page);
    const name = testName('Autosave');
    await startWorkout(page, name);
    await nameField(page).fill(`${name} typed`);
    await expect.poll(async () => Boolean(await api.findWorkout(`${name} typed`))).toBe(true);
  });

  test('an empty date or a very long name cannot block the sync', async ({ app: page, api }) => {
    await waitForSyncIdle(page);
    const name = testName('Limits');
    await startWorkout(page, name);
    await waitForSyncIdle(page);

    await page.getByLabel('Data').fill('');
    await page.getByLabel('Data').blur();
    await expect(page.getByRole('alert')).toContainText('La data è obbligatoria');
    await expect(syncStatus(page)).toHaveCount(0);
    await page.getByLabel('Data').fill('2026-12-01');
    await page.getByLabel('Data').blur();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect.poll(async () => (await api.findWorkout(name))?.date).toBe('2026-12-01');

    await nameField(page).fill(name);
    await nameField(page).press('End');
    await nameField(page).pressSequentially('x'.repeat(130));
    await nameField(page).blur();
    await expect.poll(async () => (await api.listWorkouts()).some((w) => w.name.length === 120)).toBe(true);
  });
});
