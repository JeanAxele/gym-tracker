import { test, expect } from '../fixtures';
import { addExercise, exerciseCard, fillSet, startWorkout, syncStatus, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';

test('finishing from the detail page asks first when nothing was logged', async ({ app: page, api }) => {
  await waitForSyncIdle(page);
  const name = testName('Detail finish');
  await startWorkout(page, name);
  await addExercise(page, 'Panca piana');
  await page.getByRole('button', { name: 'Indietro' }).tap();
  await page.getByRole('button', { name: 'Fine allenamento' }).tap();
  await expect(page.getByText('Non hai registrato nessuna serie.')).toBeVisible();
  await page.getByRole('button', { name: 'Torna all’allenamento' }).tap();
  await expect(page.getByText('Concluso')).toHaveCount(0);
  await waitForSyncIdle(page);
  expect((await api.findWorkout(name))?.ended_at).toBeNull();

  await page.getByRole('button', { name: 'Fine allenamento' }).tap();
  await page.getByRole('button', { name: 'Chiudi lo stesso' }).tap();
  await expect(page.getByText('Concluso')).toBeVisible();
});

test('a time far too long is explained in the row and never blocks the sync', async ({ app: page, api }) => {
  await waitForSyncIdle(page);
  const name = testName('Long time');
  await startWorkout(page, name);
  await addExercise(page, 'Plank');
  const minutes = page.getByLabel('Serie 1 minuti');
  await minutes.fill('999999999999999999999');
  await minutes.blur();
  await expect(exerciseCard(page, 'Plank').getByRole('alert')).toContainText('24 ore');
  await minutes.fill('2');
  await minutes.blur();
  await expect(exerciseCard(page, 'Plank').getByRole('alert')).toHaveCount(0);
  // Ask the server until it answers: the sync strip can show up a moment after the edit.
  await expect.poll(async () => (await api.findWorkout(name))?.exercises?.[0]?.sets[0]?.duration_seconds).toBe(120);
});

test('a year with too many digits never blocks the sync', async ({ app: page, api }) => {
  await waitForSyncIdle(page);
  const name = testName('Year');
  await startWorkout(page, name);
  await waitForSyncIdle(page);
  await page.getByLabel('Data').fill('20261-12-30');
  await page.getByLabel('Data').blur();
  await expect(page.getByRole('alert')).toContainText('Data non valida');
  await expect(syncStatus(page)).toHaveCount(0);
  await page.getByLabel('Data').fill('2026-12-30');
  await page.getByLabel('Data').blur();
  await expect.poll(async () => (await api.findWorkout(name))?.date).toBe('2026-12-30');
});

test('emptying the reps of a logged set is pointed out', async ({ app: page, api }) => {
  await waitForSyncIdle(page);
  const name = testName('Emptied');
  await startWorkout(page, name);
  await addExercise(page, 'Panca piana');
  await fillSet(page, 1, { reps: 10, weight: 60 });
  await waitForSyncIdle(page);
  const reps = page.getByLabel('Serie 1 ripetizioni');
  const alert = exerciseCard(page, 'Panca piana').getByRole('alert');
  await reps.fill('');
  await expect(alert).toHaveCount(0); // still typing
  await reps.blur();
  await expect(alert).toContainText('Scrivi un valore o elimina la serie');
  await page.getByRole('button', { name: 'Fine allenamento' }).tap();
  await expect(page.getByText('Correggi la serie evidenziata di Panca piana')).toBeVisible();

  await reps.fill('12');
  await reps.blur();
  await expect(alert).toHaveCount(0);
  await page.getByRole('button', { name: 'Fine allenamento' }).tap();
  await expect(page.getByText('Concluso')).toBeVisible();
  await expect.poll(async () => (await api.findWorkout(name))?.exercises?.[0]?.sets[0]).toMatchObject({ reps: 12, weight_kg: 60 });
});

test('the template name is ready as soon as the window opens', async ({ app: page }) => {
  await waitForSyncIdle(page);
  const name = testName('Ready');
  await startWorkout(page, name);
  // The value the field has when it appears: set a moment later, it would overwrite the typing.
  const nameWhenOpened = () => page.evaluate(() => new Promise<string>((resolve) => {
    new MutationObserver((_, observer) => {
      const input = document.querySelector<HTMLInputElement>('[role="dialog"] input');
      if (!input) return;
      observer.disconnect();
      resolve(input.value);
    }).observe(document.body, { childList: true, subtree: true });
    [...document.querySelectorAll('button')].find((button) => button.textContent === 'Salva come scheda')!.click();
  }));
  expect(await nameWhenOpened()).toBe(name);

  // Opened again after giving up on another name.
  await page.getByLabel('Nome della scheda').fill('Altro');
  await page.getByRole('button', { name: 'Annulla' }).tap();
  expect(await nameWhenOpened()).toBe(name);
});
