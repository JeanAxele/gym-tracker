import type { Page } from '@playwright/test';
import { test, expect, snap } from '../fixtures';
import { addExercise, exerciseCard, fillSet, login, startWorkout, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';
import { installFakeVoice, say, spoken } from '../helpers/voice';

test.use({ locale: 'it-IT' });
test.setTimeout(150_000);

const letters = () => Array.from({ length: 6 }, () => 'abcdefghilmnoprstuvz'[Math.floor(Math.random() * 20)]).join('');

/** Says something and waits for a reply that was not there before. */
async function ask(page: Page, text: string, reply: string): Promise<void> {
  const before = (await spoken(page)).length;
  await say(page, text);
  await expect
    .poll(async () => (await spoken(page)).slice(before).join(' | '), { timeout: 20_000, message: text })
    .toContain(reply);
}

test('a whole workout by voice, from the Home to the end', async ({ page, api }, testInfo) => {
  await installFakeVoice(page);
  await login(page);
  await waitForSyncIdle(page);
  const name = `E2e voce ${letters()}`;
  const strange = `e2e ${letters()}`; // the prefix is only for the cleanup: its digit is not a number of sets
  const workout = async () => (await api.findWorkout(name))!;
  const sets = async (exercise: string) =>
    (await workout()).exercises!.find((e) => e.exercise.name === exercise)?.sets.map((s) => [s.reps, s.weight_kg]);

  // The only tap of the whole test.
  await page.getByRole('button', { name: 'Modalità vocale' }).tap();
  await expect.poll(async () => (await spoken(page)).join()).toContain('Ti ascolto');
  await snap(page, testInfo, 'voice-home');

  await test.step('start', async () => {
    await ask(page, `nuovo allenamento ${name}`, 'Dimmi il primo esercizio');
    await expect(page).toHaveURL(/\/workouts\/-?\d+\/edit$/);
    await expect(page.getByLabel('Nome allenamento', { exact: true })).toHaveValue(name);
  });

  await test.step('log, correct, undo, remove', async () => {
    await ask(page, 'panca piana 10 a 60', 'Serie registrata');
    await ask(page, 'altra serie', 'Serie registrata');
    await ask(page, 'erano 8 a 62,5', 'Corretta la serie 2: 8 ripetizioni a 62,5 chili');
    await expect(exerciseCard(page, 'Panca piana').getByLabel('Serie 2 ripetizioni')).toHaveValue('8');
    await expect.poll(() => sets('Bench Press')).toEqual([[10, 60], [8, 62.5]]);
    await ask(page, 'annulla', 'Annullato');
    await expect.poll(() => sets('Bench Press')).toEqual([[10, 60], [10, 60]]);
    await ask(page, 'la prima serie erano 12', 'Corretta la serie 1');
    await ask(page, "togli l'ultima serie", 'Tolta la serie 2');
    await expect.poll(() => sets('Bench Press')).toEqual([[12, 60]]);
    // A server write right after a local one must not fork the workout.
    await ask(page, '5 chili in più', 'Serie registrata');
    await expect.poll(() => sets('Bench Press')).toEqual([[12, 60], [12, 65]]);
    await snap(page, testInfo, 'voice-corrected');
  });

  await test.step('rest and questions', async () => {
    await ask(page, 'recupero 2 minuti', 'Recupero: 2 minuti');
    await ask(page, 'quanto manca', 'Mancano');
    await ask(page, 'altri 30 secondi', 'Recupero: 2 minuti e');
    await ask(page, 'ferma il recupero', 'Recupero fermato');
    await ask(page, 'recupero 2 secondi', 'Recupero finito');
    await ask(page, 'quante serie ho fatto', '2 serie in un esercizio');
  });

  await test.step('an exercise that does not exist yet', async () => {
    await ask(page, `aggiungi ${strange}`, 'Lo creo?');
    await ask(page, 'ripetizioni', 'Aggiunto');
    await ask(page, `${strange.slice(4)} 15 a 20`, 'Serie registrata');
    await ask(page, `sposta ${strange} per primo`, 'ora è il numero 1');
    await expect.poll(async () => (await workout()).exercises!.map((e) => e.exercise.name.toLowerCase())).toEqual([strange, 'bench press']);
    await ask(page, `togli ${strange.slice(4)}`, 'Lo tolgo?');
    await ask(page, 'sì', 'Tolto');
    await expect.poll(async () => (await workout()).exercises!.length).toBe(1);
    await ask(page, 'annulla', 'Annullato');
    await expect.poll(async () => (await workout()).exercises!.map((e) => e.sets.length)).toEqual([1, 2]);
  });

  await test.step('rounds', async () => {
    await ask(page, 'avvia 2 round da 5 secondi senza pausa al sacco', '2 round da 5 secondi');
    const running = page.getByRole('dialog', { name: 'Timer a round in corso' });
    await expect(running).toContainText('Preparati');
    await say(page, 'prossimo round');
    await expect(running).toContainText('Round 1 di 2');
    await ask(page, 'pausa', 'In pausa');
    await expect(running).toContainText('In pausa');
    await snap(page, testInfo, 'voice-rounds');
    await ask(page, 'riprendi', 'Si riparte');
    await expect.poll(async () => (await spoken(page)).join(), { timeout: 20_000 }).toContain('Round finiti');
    await expect(running).toHaveCount(0);
    await expect
      .poll(async () => (await workout()).exercises!.find((e) => e.exercise.name === 'Heavy Bag')?.sets.map((s) => s.duration_seconds))
      .toEqual([5, 5]);
  });

  await test.step('finish', async () => {
    await ask(page, 'fine allenamento', "Chiudo l'allenamento");
    await ask(page, 'sì', 'Allenamento chiuso');
    await expect(page.getByText('Concluso')).toBeVisible();
    expect((await workout()).ended_at).not.toBeNull();
  });
});

test('a scheda by voice: "fine serie" follows it and tells what comes next', async ({ page, api }, testInfo) => {
  await installFakeVoice(page);
  await login(page);
  await waitForSyncIdle(page);
  const word = letters();

  // The scheda, by hand.
  await startWorkout(page, testName('Source'));
  await addExercise(page, 'Panca piana');
  await fillSet(page, 1, { reps: 10, weight: 60 }, exerciseCard(page, 'Panca piana'));
  await exerciseCard(page, 'Panca piana').getByRole('button', { name: 'Aggiungi serie' }).tap();
  await fillSet(page, 2, { reps: 10, weight: 60 }, exerciseCard(page, 'Panca piana'));
  await addExercise(page, 'Lento avanti');
  await fillSet(page, 1, { reps: 8, weight: 40 }, exerciseCard(page, 'Lento avanti'));
  await waitForSyncIdle(page, 45_000);
  await page.getByRole('button', { name: 'Salva come scheda' }).tap();
  await page.getByLabel('Nome della scheda').fill(`E2E ${word}`);
  await page.getByRole('button', { name: 'Salva scheda' }).tap();
  await expect(page).toHaveURL(/\/templates\/\d+$/);

  await page.getByRole('navigation', { name: 'Menu principale' }).getByRole('link', { name: 'Home' }).tap();
  await page.getByRole('button', { name: 'Modalità vocale' }).tap();
  await expect.poll(async () => (await spoken(page)).join()).toContain('è ancora aperto'); // the source workout
  await ask(page, `inizia scheda ${word}`, 'Panca piana, 2 serie da 10 ripetizioni');
  await ask(page, 'cosa manca', 'Mancano: Panca piana, 2 serie. Lento avanti, una serie.');
  await ask(page, 'fine serie', 'Serie 1 di 2 registrata: 10 ripetizioni');
  await ask(page, 'recupero 1 secondo', 'Recupero finito. Panca piana, serie 2 di 2');
  await ask(page, 'annulla', 'Annullato');
  await ask(page, 'cosa manca', 'Panca piana, 2 serie');
  await ask(page, 'fine serie', 'Serie 1 di 2 registrata');
  await ask(page, 'fine serie', 'Prossimo: Lento avanti, una serie da 8 ripetizioni');
  await ask(page, "quanto ho fatto l'ultima volta di panca", 'Panca piana, oggi: 2 serie da 10 ripetizioni a 60 chili');
  await snap(page, testInfo, 'voice-scheda');
  await ask(page, 'fine allenamento', 'Resta una serie in programma. Chiudo');
  await ask(page, 'annulla', 'resta aperto');
  await ask(page, 'fine serie', 'Serie in programma finite');

  await expect
    .poll(async () => (await api.findWorkout(`E2E ${word}`))?.exercises?.map((e) => e.sets.length), { timeout: 20_000 })
    .toEqual([2, 1]);
});

test('an exercise is added with its sets, and sets without a name go to the exercise being done', async ({ page, api }) => {
  await installFakeVoice(page);
  await login(page);
  const name = testName('Natural phrases');
  await startWorkout(page, name);
  await addExercise(page, 'Panca piana');
  await waitForSyncIdle(page);
  await page.getByRole('button', { name: 'Modalità vocale' }).tap();
  await expect.poll(async () => (await spoken(page)).join()).toContain('Modalità vocale attiva');

  await ask(page, 'aggiungi stacco 2 serie da 5 a centottanta chili', 'Stacco da terra: 2 serie da 5 ripetizioni a 180 chili');
  await ask(page, 'fine serie', 'Serie 1 di 2 registrata');
  await ask(page, 'fine serie', 'serie finite');
  await ask(page, 'stesso peso 4 ripetizioni', 'Stacco da terra. Serie registrata: 4 ripetizioni a 180 chili');
  await ask(page, 'aggiungi una serie', 'Stacco da terra. Serie registrata: 4 ripetizioni a 180 chili');
  // No name: the exercise being done, which changes with the last one named.
  await ask(page, 'panca 10 a 60', 'Serie registrata: 10 ripetizioni a 60 chili');
  await ask(page, '8 a 62 virgola 5', 'Panca piana. Serie registrata: 8 ripetizioni a 62,5 chili');

  const saved = (await api.findWorkout(name))!.exercises!;
  const sets = (exercise: string) => saved.find((e) => e.exercise.name === exercise)!.sets.map((s) => [s.reps, s.weight_kg]);
  expect(sets('Deadlift')).toEqual([[5, 180], [5, 180], [4, 180], [4, 180]]);
  expect(sets('Bench Press')).toEqual([[10, 60], [8, 62.5]]);
});
