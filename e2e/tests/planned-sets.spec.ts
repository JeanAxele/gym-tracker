import type { Page } from '@playwright/test';
import { test, expect, snap } from '../fixtures';
import { addExercise, fillSet, startWorkout, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';

const done = (page: Page, set: number) => page.getByRole('button', { name: `Serie ${set} fatta`, exact: true });

/** A workout started from a template with three planned sets of 8 at 40 kg. */
async function startFromTemplate(page: Page, name: string) {
  await waitForSyncIdle(page);
  await startWorkout(page, testName('Plan source'));
  await addExercise(page, 'Lento avanti');
  for (const set of [1, 2, 3]) {
    if (set > 1) await page.getByRole('button', { name: 'Aggiungi serie' }).tap();
    await fillSet(page, set, { reps: 8, weight: 40 });
  }
  await waitForSyncIdle(page);
  await page.getByRole('button', { name: 'Salva come scheda' }).tap();
  await page.getByLabel('Nome della scheda').fill(name);
  await page.getByRole('button', { name: 'Salva scheda' }).tap();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await page.getByRole('button', { name: 'Inizia' }).tap();
  await expect(page.getByLabel('Serie 3 ripetizioni')).toHaveValue('8');
  await expect(page.getByLabel('Serie 1 peso (kg)')).toHaveValue('40');
}

test('a planned set is logged with one tap, never by just touching a field', async ({ app: page, api }, testInfo) => {
  const name = testName('Plan');
  await startFromTemplate(page, name);
  const sets = async () => (await api.findWorkout(name))?.exercises?.[0]?.sets.map((s) => [s.reps, s.weight_kg]);
  await waitForSyncIdle(page);

  // Looking is not doing.
  await page.getByLabel('Serie 1 ripetizioni').tap();
  await page.getByLabel('Serie 1 ripetizioni').blur();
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
  await page.getByLabel('Serie 2 ripetizioni').fill('7');
  await page.getByLabel('Serie 2 ripetizioni').blur();
  await expect(done(page, 2)).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Fine allenamento' }).tap();
  // The forgotten set is pointed out, and going back changes nothing.
  await expect(page.getByText('Resta 1 serie prevista senza spunta')).toBeVisible();
  await page.getByRole('button', { name: 'Torna all’allenamento' }).tap();
  await expect(done(page, 3)).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Fine allenamento' }).tap();
  await page.getByRole('button', { name: 'Chiudi lo stesso' }).tap();
  await expect(page.getByText('Concluso')).toBeVisible();
  await expect.poll(sets).toEqual([[8, 40], [7, 40]]);
});

test('an empty set cannot be confirmed', async ({ app: page }) => {
  await waitForSyncIdle(page);
  await startWorkout(page, testName('Empty'));
  await addExercise(page, 'Panca piana');
  await expect(done(page, 1)).toBeDisabled();
  await page.getByLabel('Serie 1 ripetizioni').fill('10');
  await expect(done(page, 1)).toHaveAttribute('aria-pressed', 'true');
});
