import { test, expect } from '../fixtures';
import { addExercise, exerciseCard, goOffline, goOnline, login, startWorkout, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';
import { installFakeVoice, say, spoken } from '../helpers/voice';

test.use({ locale: 'it-IT' });

test('signal lost right after a set by voice: that set and the ones typed by hand are both kept', async ({ page, api, context }) => {
  await installFakeVoice(page);
  await login(page);
  const name = testName('Voice drop');
  await waitForSyncIdle(page);
  await startWorkout(page, name);
  await addExercise(page, 'Panca piana');
  const sets = async () => (await api.findWorkout(name))?.exercises?.map((e) => e.sets.map((s) => [s.reps, s.weight_kg]));
  await expect.poll(sets).toEqual([[]]);
  await waitForSyncIdle(page);
  await page.getByRole('button', { name: 'Modalità vocale' }).tap();
  await expect.poll(async () => (await spoken(page)).join()).toContain('attiva');

  // The server saves the set, but the phone cannot read the workout again.
  await page.route(/\/api\/workouts\/\d+$/, (route) => route.abort());
  await say(page, 'panca piana 10 a 60');
  await expect.poll(async () => (await spoken(page)).join()).toContain('Serie registrata');
  await goOffline(context, page);
  const card = exerciseCard(page, 'Panca piana');
  await card.getByLabel('Serie 1 ripetizioni').fill('8');
  await card.getByLabel('Serie 1 peso (kg)').fill('65');
  await card.getByLabel('Serie 1 peso (kg)').blur();
  await page.unroute(/\/api\/workouts\/\d+$/);
  await goOnline(context, page);

  await expect.poll(sets, { timeout: 30_000 }).toEqual([[[10, 60], [8, 65]]]);
  await waitForSyncIdle(page);
  // The open page shows both, and keeps working on the right set.
  await expect(card.getByLabel('Serie 1 ripetizioni')).toHaveValue('10');
  await expect(card.getByLabel('Serie 2 ripetizioni')).toHaveValue('8');
  await card.getByLabel('Serie 2 ripetizioni').fill('9');
  await card.getByLabel('Serie 2 ripetizioni').blur();
  await expect.poll(sets).toEqual([[[10, 60], [9, 65]]]);
});
