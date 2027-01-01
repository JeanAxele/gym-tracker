import { test, expect, snap } from '../fixtures';
import { addExercise, goOffline, startWorkout, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';

test.describe('exercise picker', () => {
  test('search filters the list, empty search explains itself, picked exercise is marked', async ({ app: page }, testInfo) => {
    await waitForSyncIdle(page);
    await startWorkout(page, testName('Picker'));
    await page.getByRole('button', { name: 'Aggiungi esercizio' }).tap();

    const search = page.getByLabel('Cerca esercizi');
    await expect(search).toBeFocused();
    const all = page.locator('ul li button');
    await expect(all.first()).toBeVisible();
    const total = await all.count();
    expect(total).toBeGreaterThan(5);

    await search.fill('squat');
    await expect(page.getByRole('button', { name: /^Squat/ }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^Panca piana/ })).toHaveCount(0);
    expect(await all.count()).toBeLessThan(total);
    await snap(page, testInfo, 'picker-filtered');

    await search.fill('zzzz-no-such-exercise');
    await expect(page.getByText(/Nessun esercizio per/)).toBeVisible();
    await snap(page, testInfo, 'picker-empty');

    await search.fill('Bench');
    await page.getByRole('button', { name: /^Panca piana/ }).first().tap();
    await expect(page.getByRole('button', { name: 'Togli Panca piana' })).toBeVisible();

    // reopen: already-added exercise is flagged
    await page.getByRole('button', { name: 'Aggiungi esercizio' }).tap();
    await page.getByLabel('Cerca esercizi').fill('Bench');
    await expect(page.getByRole('button', { name: /^Panca piana/ }).first().getByText('Aggiunto')).toBeVisible();
  });

  test('every set field is a comfortable touch target', async ({ app: page }) => {
    await waitForSyncIdle(page);
    await startWorkout(page, testName('Touch'));
    await addExercise(page, 'Panca piana');
    for (const label of ['Serie 1 ripetizioni', 'Serie 1 peso (kg)', 'Elimina serie 1']) {
      const box = await page.getByLabel(label).boundingBox();
      expect(box, label).not.toBeNull();
      expect(box!.height, `${label} height`).toBeGreaterThanOrEqual(40);
      expect(box!.width, `${label} width`).toBeGreaterThanOrEqual(30);
    }
  });

  test('an exercise just created can be picked again with no signal', async ({ app: page, context }) => {
    await waitForSyncIdle(page);
    await startWorkout(page, testName('Created'));
    const exercise = testName('Hip thrust');
    await page.getByRole('button', { name: 'Aggiungi esercizio' }).tap();
    await page.getByRole('button', { name: 'Crea esercizio personale' }).tap();
    await page.getByLabel('Nome', { exact: true }).fill(exercise);
    await page.getByRole('button', { name: 'Crea esercizio', exact: true }).tap();
    await expect(page.getByRole('button', { name: `Togli ${exercise}` })).toBeVisible();

    await goOffline(context, page);
    await startWorkout(page, testName('Created offline'));
    await addExercise(page, exercise);
  });
});
