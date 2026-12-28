import type { Locator, Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { addExercise, exerciseCard, fillSet, startWorkout, syncStatus, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';

// fill() pastes the whole value at once and hides bugs that only show key by key.
async function typeInto(field: Locator, text: string): Promise<void> {
  await field.fill('');
  await field.pressSequentially(text, { delay: 30 });
}

const errorIn = (page: Page, exercise: string) => exerciseCard(page, exercise).getByRole('alert');

test.describe('typing set values key by key', () => {
  test('distance and duration keep exactly what was typed', async ({ app: page, api }) => {
    await waitForSyncIdle(page);
    const name = testName('Typed');
    await startWorkout(page, name);

    await addExercise(page, 'Plank');
    const seconds = exerciseCard(page, 'Plank').getByLabel('Serie 1 secondi');
    await typeInto(seconds, '605');
    await expect(seconds).toHaveValue('605');
    await seconds.blur();
    await expect(exerciseCard(page, 'Plank').getByLabel('Serie 1 minuti')).toHaveValue('10');
    await expect(seconds).toHaveValue('5');

    const run = `Run ${Date.now()}`;
    await page.getByRole('button', { name: 'Aggiungi esercizio' }).tap();
    await page.getByRole('button', { name: 'Crea esercizio personale' }).tap();
    await page.getByLabel('Nome', { exact: true }).fill(run);
    await page.getByRole('radio', { name: 'Distanza' }).check();
    await page.getByRole('button', { name: 'Crea esercizio' }).tap();
    const km = exerciseCard(page, run).getByLabel('Serie 1 distanza (km)');
    for (const value of ['0.05', '10.05', '1.05']) {
      await typeInto(km, value);
      await expect(km).toHaveValue(value);
      await km.blur();
      await expect(km).toHaveValue(value);
    }

    await waitForSyncIdle(page);
    const sets = (await api.findWorkout(name))?.exercises?.map((e) => e.sets[0]);
    expect(sets).toMatchObject([{ duration_seconds: 605 }, { distance_meters: 1050 }]);
  });

  test('an emptied weight stays empty', async ({ app: page, api }) => {
    await waitForSyncIdle(page);
    const name = testName('No weight');
    await startWorkout(page, name);
    await addExercise(page, 'Panca piana');
    await fillSet(page, 1, { reps: 10, weight: 60 });
    await waitForSyncIdle(page);

    await page.getByLabel('Serie 1 peso (kg)').fill('');
    await page.getByLabel('Serie 1 peso (kg)').blur();
    await expect
      .poll(async () => (await api.findWorkout(name))?.exercises?.[0]?.sets[0]?.weight_kg)
      .toBeNull();
    await page.reload();
    await expect(page.getByLabel('Serie 1 ripetizioni')).toHaveValue('10');
    await expect(page.getByLabel('Serie 1 peso (kg)')).toHaveValue('');
  });

  test('an impossible value is explained in the row and never blocks the sync', async ({ app: page, api }) => {
    await waitForSyncIdle(page);
    const name = testName('Invalid');
    await startWorkout(page, name);
    await addExercise(page, 'Panca piana');
    await fillSet(page, 1, { reps: 10, weight: 60 });
    await waitForSyncIdle(page);

    const weight = page.getByLabel('Serie 1 peso (kg)');
    for (const bad of ['-5', '10000']) {
      await weight.fill(bad);
      await weight.blur();
      await expect(errorIn(page, 'Panca piana')).toContainText('Il peso deve essere');
      await expect(syncStatus(page)).toHaveCount(0);
    }
    await page.getByRole('button', { name: 'Fine allenamento' }).tap();
    await expect(page.getByText('Correggi la serie evidenziata di Panca piana')).toBeVisible();
    expect((await api.findWorkout(name))?.exercises?.[0]?.sets[0]?.weight_kg).toBe(60);

    await weight.fill('62.5');
    await weight.blur();
    await expect(errorIn(page, 'Panca piana')).toHaveCount(0);
    await page.getByRole('button', { name: 'Fine allenamento' }).tap();
    await expect(page.getByText('Concluso')).toBeVisible();
    await waitForSyncIdle(page);
    expect((await api.findWorkout(name))?.exercises?.[0]?.sets[0]?.weight_kg).toBe(62.5);
  });
});
