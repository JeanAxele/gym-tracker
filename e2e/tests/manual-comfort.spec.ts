import { test, expect, snap } from '../fixtures';
import { addExercise, exerciseCard, fillSet, startWorkout, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';

test('weight buttons prepare the next sets without logging them, and correct the ones done', async ({ app: page, api }, testInfo) => {
  await waitForSyncIdle(page);
  const source = testName('Comfort source');
  const name = testName('Comfort');
  await startWorkout(page, source);
  await addExercise(page, 'Lento avanti');
  await fillSet(page, 1, { reps: 8, weight: 40 });
  await page.getByRole('button', { name: 'Aggiungi serie' }).tap();
  await expect(page.getByLabel('Serie 2 peso (kg)')).toHaveValue('40'); // like the set before
  await fillSet(page, 2, { reps: 8, weight: 40 });
  await waitForSyncIdle(page);
  await page.getByRole('button', { name: 'Salva come scheda' }).tap();
  await page.getByLabel('Nome della scheda').fill(name);
  await page.getByRole('button', { name: 'Salva scheda' }).tap();
  await page.getByRole('button', { name: 'Inizia' }).tap();
  await expect(page.getByLabel('Serie 2 peso (kg)')).toHaveValue('40');
  const sets = async () => (await api.findWorkout(name))?.exercises?.[0]?.sets.map((s) => [s.reps, s.weight_kg]);

  // Still to do: the weight changes, nothing is logged, the next set follows.
  await page.getByRole('button', { name: 'Serie 1 più peso' }).tap();
  await expect(page.getByLabel('Serie 1 peso (kg)')).toHaveValue('42.5');
  await expect(page.getByLabel('Serie 2 peso (kg)')).toHaveValue('42.5');
  await page.waitForTimeout(1000);
  await waitForSyncIdle(page);
  expect(await sets()).toEqual([]);
  await expect(page.getByRole('timer')).toHaveCount(0);

  await page.getByRole('button', { name: 'Serie 1 fatta' }).tap();
  await expect.poll(sets).toEqual([[8, 42.5]]);

  // Done: it is a correction, and the next set stays as it was.
  await page.getByRole('button', { name: 'Serie 1 meno peso' }).tap();
  await expect.poll(sets).toEqual([[8, 40]]);
  await expect(page.getByLabel('Serie 2 peso (kg)')).toHaveValue('42.5');

  // Everything fits on a narrow phone, on one line.
  const row = await Promise.all(['Serie 1 ripetizioni', 'Serie 1 peso (kg)', 'Elimina serie 1'].map(async (label) =>
    (await page.getByLabel(label).boundingBox())!));
  expect(new Set(row.map((box) => Math.round(box.y / 10))).size).toBe(1);
  expect(row[2].x + row[2].width).toBeLessThanOrEqual(345);
  await snap(page, testInfo, 'weight-buttons');
});

test('an unusual weight is pointed out after typing, and still saved', async ({ app: page, api }) => {
  await waitForSyncIdle(page);
  await startWorkout(page, testName('Usual'));
  await addExercise(page, 'Lento avanti');
  await fillSet(page, 1, { reps: 8, weight: 40 });
  await waitForSyncIdle(page);
  await page.getByRole('button', { name: 'Fine allenamento' }).tap();
  await expect(page.getByText('Concluso')).toBeVisible();

  const name = testName('Unusual');
  await startWorkout(page, name);
  await addExercise(page, 'Lento avanti');
  const card = exerciseCard(page, 'Lento avanti');
  await card.getByLabel('Serie 1 ripetizioni').fill('8');
  await card.getByLabel('Serie 1 peso (kg)').fill('400');
  await expect(card.getByText('Peso insolito')).toHaveCount(0); // not while typing
  await card.getByLabel('Serie 1 peso (kg)').blur();
  await expect(card.getByText('Peso insolito: l’ultima volta 40 kg.')).toBeVisible();
  await expect.poll(async () => (await api.findWorkout(name))?.exercises?.[0]?.sets[0]?.weight_kg).toBe(400);
  await card.getByLabel('Serie 1 peso (kg)').fill('42');
  await card.getByLabel('Serie 1 peso (kg)').blur();
  await expect(card.getByText('Peso insolito')).toHaveCount(0);
});

test('each exercise can have its own rest', async ({ app: page }, testInfo) => {
  await waitForSyncIdle(page);
  await startWorkout(page, testName('Own rest'));
  await addExercise(page, 'Panca piana');
  await addExercise(page, 'Lento avanti');
  const timer = page.getByRole('timer', { name: 'Timer di recupero' });
  await page.getByLabel('Recupero per Panca piana').selectOption('180');

  await fillSet(page, 1, { reps: 5, weight: 80 }, exerciseCard(page, 'Panca piana'));
  await expect(timer).toContainText(/3:00|2:5/);
  await snap(page, testInfo, 'own-rest');
  await fillSet(page, 1, { reps: 8, weight: 40 }, exerciseCard(page, 'Lento avanti'));
  await expect(timer).toContainText(/1:30|1:2/);

  await page.reload(); // remembered on this phone
  await expect(page.getByLabel('Recupero per Panca piana')).toHaveValue('180');
  await page.getByLabel('Recupero per Panca piana').selectOption('default');
  await page.reload();
  await expect(page.getByLabel('Recupero per Panca piana')).toHaveValue('default');
});
