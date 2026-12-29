import { test, expect, snap } from '../fixtures';
import {
  addExercise,
  exerciseCard,
  fillSet,
  goOffline,
  goOnline,
  startWorkout,
  syncStatus,
  waitForSyncIdle,
} from '../helpers/app';
import { testName } from '../helpers/env';

// The app is local-first: a workout can be created, edited and finished with no signal at all.
test.describe('offline-first workouts', () => {
  test('a workout created and finished entirely offline syncs when the signal returns', async ({
    app: page,
    context,
    api,
  }, testInfo) => {
    const name = testName('Basement Gym');
    await waitForSyncIdle(page); // history downloaded for offline use
    await goOffline(context, page);
    await expect(syncStatus(page)).toContainText('offline');

    await startWorkout(page, name);
    await addExercise(page, 'Curl con bilanciere');
    await fillSet(page, 1, { reps: 12, weight: 20 }, exerciseCard(page, 'Curl con bilanciere'));
    await page.getByRole('button', { name: 'Fine allenamento' }).tap();
    await expect(page.getByText('Concluso')).toBeVisible();
    await snap(page, testInfo, 'finished-offline');

    // nothing reached the server yet
    await goOnline(context, page);
    await waitForSyncIdle(page, 60_000);
    await snap(page, testInfo, 'synced');

    await expect.poll(async () => (await api.findWorkout(name))?.ended_at ?? null, { timeout: 45_000 }).not.toBeNull();
    const server = await api.findWorkout(name);
    expect(server?.exercises).toHaveLength(1);
    expect(server?.exercises?.[0]?.exercise.name).toBe('Barbell Curl');
    expect(server?.exercises?.[0]?.sets.map((s) => [s.reps, s.weight_kg])).toEqual([[12, 20]]);
  });

  test('offline changes survive a reload while still offline', async ({ app: page, context }) => {
    const name = testName('Reload Offline');
    await waitForSyncIdle(page);
    await startWorkout(page, name);
    await addExercise(page, 'Alzate laterali');
    await waitForSyncIdle(page, 45_000);

    await goOffline(context, page);
    await fillSet(page, 1, { reps: 15, weight: 8 }, exerciseCard(page, 'Alzate laterali'));
    // Reload through the SPA router: the app shell is not served offline, the local store is.
    await page.getByRole('navigation', { name: 'Menu principale' }).getByRole('link', { name: 'Home' }).tap();
    await page.getByRole('link', { name: new RegExp(name) }).tap();
    await page.getByRole('link', { name: 'Modifica' }).tap();
    await expect(exerciseCard(page, 'Alzate laterali').getByLabel('Serie 1 ripetizioni')).toHaveValue('15');
    await expect(exerciseCard(page, 'Alzate laterali').getByLabel('Serie 1 peso (kg)')).toHaveValue('8');
    await goOnline(context, page);
  });

  test('pending changes show an indicator and clear after sync', async ({ app: page, context }) => {
    const name = testName('Indicator');
    await waitForSyncIdle(page);
    await startWorkout(page, name);
    await addExercise(page, 'Face pull');
    await waitForSyncIdle(page, 45_000);

    await goOffline(context, page);
    await fillSet(page, 1, { reps: 20, weight: 15 }, exerciseCard(page, 'Face pull'));
    await expect(syncStatus(page)).toHaveText('Sei offline. Salvo tutto sul telefono.');

    await goOnline(context, page);
    await waitForSyncIdle(page, 45_000);
    await expect(syncStatus(page)).toHaveCount(0);
  });

  test('recovers by itself when the phone says "online" but the network is dead', async ({ app: page }) => {
    await waitForSyncIdle(page);
    await page.route('**/api/**', (route) => route.abort());
    await page.reload();
    await expect(syncStatus(page)).toContainText('Server non raggiungibile');
    await page.unroute('**/api/**');
    await waitForSyncIdle(page, 30_000);
  });

  test('opens at once on a connection that never answers', async ({ app: page }) => {
    const name = testName('Dead Wifi');
    await waitForSyncIdle(page);
    await startWorkout(page, name);
    await addExercise(page, 'Face pull');
    await fillSet(page, 1, { reps: 12, weight: 20 }, exerciseCard(page, 'Face pull'));
    await waitForSyncIdle(page, 45_000);

    // Full bars, but requests just hang: the phone still says it is online.
    await page.route('**/api/**', () => {});
    await page.goto('/home');
    await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible({ timeout: 5000 });
    await page.getByRole('link', { name: new RegExp(name) }).tap();
    await page.getByRole('link', { name: 'Modifica' }).tap({ timeout: 5000 });
    await expect(exerciseCard(page, 'Face pull').getByLabel('Serie 1 ripetizioni')).toHaveValue('12', { timeout: 5000 });
    await page.unroute('**/api/**');
  });
});
