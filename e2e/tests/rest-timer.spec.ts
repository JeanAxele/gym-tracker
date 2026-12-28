import type { Page } from '@playwright/test';
import { test, expect, snap } from '../fixtures';
import { addExercise, exerciseCard, goOffline, login, startWorkout, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';
import { installFakeVoice, say, spoken } from '../helpers/voice';

test.use({ locale: 'it-IT' });

const timer = (page: Page) => page.getByRole('timer', { name: 'Timer di recupero' });
const length = (page: Page) => page.getByLabel('Recupero dopo ogni serie');

async function logSet(page: Page, set: number, reps: string) {
  const field = exerciseCard(page, 'Panca piana').getByLabel(`Serie ${set} ripetizioni`);
  await field.fill(reps);
  await field.blur();
}

test.describe('rest timer', () => {
  test('starts once per set, survives a reload, can be changed and stopped', async ({ app: page }, testInfo) => {
    await waitForSyncIdle(page);
    await startWorkout(page, testName('Rest'));
    await addExercise(page, 'Panca piana');
    await expect(timer(page)).toHaveCount(0);

    // Moving from reps to weight is still the same set.
    const card = exerciseCard(page, 'Panca piana');
    await card.getByLabel('Serie 1 ripetizioni').fill('10');
    await card.getByLabel('Serie 1 peso (kg)').fill('60');
    await expect(timer(page)).toHaveCount(0);
    await card.getByLabel('Serie 1 peso (kg)').blur();
    await expect(timer(page)).toContainText('1:2');
    await snap(page, testInfo, 'rest-timer');

    await page.getByRole('button', { name: '15 secondi in più' }).tap();
    await expect(timer(page)).toContainText('1:4');
    await page.reload();
    await expect(timer(page)).toContainText(/1:[34]/);

    await page.getByRole('button', { name: 'Ferma il timer' }).tap();
    await logSet(page, 1, '9'); // a correction is not a new set
    await expect(timer(page)).toHaveCount(0);
  });

  test('announces the end, also offline, and stays off when disabled', async ({ app: page, context }) => {
    await page.evaluate(() => localStorage.setItem('gym.rest-seconds', '2'));
    await waitForSyncIdle(page);
    await startWorkout(page, testName('Rest end'));
    await addExercise(page, 'Panca piana');
    await waitForSyncIdle(page);
    await goOffline(context, page);
    await logSet(page, 1, '10');
    await expect(timer(page)).toContainText('Recupero finito');

    await length(page).selectOption('0');
    await expect(timer(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Aggiungi serie' }).tap();
    await logSet(page, 2, '8');
    await expect(timer(page)).toHaveCount(0);
  });

  test('voice: "fine serie" starts it, "annulla" does not', async ({ page, api }) => {
    void api;
    await installFakeVoice(page);
    await login(page);
    await waitForSyncIdle(page);
    await startWorkout(page, testName('Rest voice'));
    await waitForSyncIdle(page);
    await page.getByRole('button', { name: 'Modalità vocale' }).tap();
    const heard = (text: string) => expect.poll(async () => (await spoken(page)).join(' ')).toContain(text);
    await heard('attiva');
    await say(page, 'panca piana 3 serie da 10 a 60 kg');
    await heard('3 serie');
    await expect(timer(page)).toHaveCount(0);
    await say(page, 'fine serie');
    await heard('Serie 1 di 3');
    await expect(timer(page)).toBeVisible();
    await page.getByRole('button', { name: 'Ferma il timer' }).tap();
    await say(page, 'annulla');
    await heard('Annullato');
    await expect(timer(page)).toHaveCount(0);
  });
});
