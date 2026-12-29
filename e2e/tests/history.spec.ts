import type { Page } from '@playwright/test';
import { test, expect, snap } from '../fixtures';
import { addExercise, exerciseCard, fillSet, goOffline, startWorkout, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';

async function finish(page: Page) {
  await page.getByRole('button', { name: 'Fine allenamento' }).tap();
  await expect(page.getByText('Concluso')).toBeVisible();
}

test('last session, volume and records, online and offline', async ({ app: page, context }, testInfo) => {
  const row = 'Rematore con bilanciere';
  await waitForSyncIdle(page);

  // First time ever: totals, but no record.
  const first = testName('Row one');
  await startWorkout(page, first);
  await addExercise(page, row);
  await expect(exerciseCard(page, row)).not.toContainText('Ultima volta');
  await fillSet(page, 1, { reps: 10, weight: 50 });
  await page.getByRole('button', { name: 'Aggiungi serie' }).tap();
  await fillSet(page, 2, { reps: 8, weight: 52.5 });
  await finish(page);
  await expect(page.getByText('1 esercizio · 2 serie · 920 kg sollevati')).toBeVisible();
  await expect(page.getByText('Nuovo record')).toHaveCount(0);
  await waitForSyncIdle(page);
  await page.getByRole('button', { name: 'Torna alla Home' }).tap();
  await expect(page.getByRole('link', { name: new RegExp(first) })).toContainText('2 serie · 920 kg');

  // Second time without a signal: same help as online.
  await goOffline(context, page);
  await startWorkout(page, testName('Row two'));
  await addExercise(page, row);
  await expect(exerciseCard(page, row)).toContainText('10×50 kg, 8×52.5 kg');
  await expect(page.getByLabel('Serie 1 peso (kg)')).toHaveValue('52.5');
  await snap(page, testInfo, 'last-time-offline');
  await fillSet(page, 1, { reps: 6, weight: 55 });
  await page.getByRole('button', { name: 'Aggiungi serie' }).tap();
  await fillSet(page, 2, { reps: 8, weight: 50 });
  await finish(page);
  await expect(page.getByRole('listitem').filter({ hasText: 'Nuovo record' })).toContainText('6 rip. · 55 kg');
  await expect(page.getByText('Nuovo record')).toHaveCount(1);
  await snap(page, testInfo, 'record');
});

test('a workout deleted on another device no longer counts as the last session', async ({ app: page, api, context }) => {
  const exercise = 'Pushdown tricipiti';
  await waitForSyncIdle(page);
  const wrong = testName('Typed wrong');
  await startWorkout(page, wrong);
  await addExercise(page, exercise);
  await fillSet(page, 1, { reps: 10, weight: 300 });
  await finish(page);
  await waitForSyncIdle(page);
  await page.goto('/home');
  await expect(page.getByRole('link', { name: new RegExp(wrong) })).toBeVisible();
  await waitForSyncIdle(page);

  await api.deleteWorkout((await api.findWorkout(wrong))!.id);
  await page.reload();
  await expect(page.getByRole('link', { name: new RegExp(wrong) })).toHaveCount(0);
  await waitForSyncIdle(page);

  await goOffline(context, page);
  await startWorkout(page, testName('After'));
  await addExercise(page, exercise);
  await expect(exerciseCard(page, exercise)).not.toContainText('Ultima volta');
  await expect(page.getByLabel('Serie 1 peso (kg)')).toHaveValue('');
});
