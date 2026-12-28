import { test, expect, snap } from '../fixtures';
import { exerciseCard, goOffline, goOnline, login, startWorkout, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';
import { installFakeVoice, say, spoken } from '../helpers/voice';

test.use({ locale: 'it-IT' });

// The manual Galaxy S21 voice checklist (docs/AI_HANDOFF.md 2.19), without a human.
test('voice mode: plan, log, undo, ignore chatter, finish', async ({ page, api }, testInfo) => {
  await installFakeVoice(page);
  await login(page);
  await waitForSyncIdle(page);

  const name = testName('Voice');
  const bench = 'Panca piana';
  const heard = async (text: string) =>
    expect.poll(async () => (await spoken(page)).join(' | '), { timeout: 20_000 }).toContain(text);
  const serverSets = async () =>
    (await api.findWorkout(name))?.exercises?.find((e) => e.exercise.name === 'Bench Press')?.sets.map((s) => [s.reps, s.weight_kg]);

  await startWorkout(page, name);
  await waitForSyncIdle(page);

  await test.step('turn voice mode on', async () => {
    await page.getByRole('button', { name: 'Modalità vocale' }).tap();
    await heard('Modalità vocale attiva');
  });

  await test.step('a plan adds the exercise but logs nothing', async () => {
    await say(page, 'panca piana 3 serie da 10 a 60 kg');
    await heard('3 serie');
    await expect(exerciseCard(page, bench)).toBeVisible();
    expect(await serverSets()).toEqual([]);
    await snap(page, testInfo, 'voice-01-plan');
  });

  await test.step('"fine serie" three times logs three sets', async () => {
    for (const n of [1, 2, 3]) {
      await say(page, 'fine serie');
      await heard(`Serie ${n} di 3 registrata`);
    }
    expect(await serverSets()).toEqual([[10, 60], [10, 60], [10, 60]]);
    await expect(exerciseCard(page, bench).getByLabel('Serie 3 ripetizioni')).toHaveValue('10');
    await snap(page, testInfo, 'voice-02-three-sets');
  });

  await test.step('"annulla" removes the last set', async () => {
    await say(page, 'annulla');
    await heard('Annullato');
    expect(await serverSets()).toEqual([[10, 60], [10, 60]]);
    await expect(exerciseCard(page, bench).getByLabel('Serie 3 ripetizioni')).toHaveCount(0);
  });

  await test.step('chatter is ignored', async () => {
    await say(page, 'ciao come stai oggi');
    await expect(page.getByText('Ignorato', { exact: false })).toBeVisible();
    expect(await serverSets()).toHaveLength(2);
  });

  await test.step('"fine allenamento" can be cancelled, then confirmed', async () => {
    await say(page, 'fine allenamento');
    await heard("Chiudo l'allenamento");
    await say(page, 'annulla');
    await heard("l'allenamento resta aperto");
    expect((await api.findWorkout(name))?.ended_at).toBeNull();

    await say(page, 'fine allenamento');
    await heard('Allenamento chiuso');
    expect((await api.findWorkout(name))?.ended_at).not.toBeNull();
    // The summary opens by itself, already showing the workout.
    await expect(page.getByText('Concluso')).toBeVisible();
    await expect(page.getByText('Carico l’allenamento')).toHaveCount(0);
    await snap(page, testInfo, 'voice-03-finished');
  });
});

test('voice mode: losing signal turns it off, manual entry still works', async ({ page, context, api }) => {
  void api;
  await installFakeVoice(page);
  await login(page);
  await waitForSyncIdle(page);
  await startWorkout(page, testName('Voice offline'));
  await waitForSyncIdle(page);
  await page.getByRole('button', { name: 'Modalità vocale' }).tap();
  await expect.poll(() => spoken(page)).toContain('Modalità vocale attiva.');

  await goOffline(context, page);
  await expect.poll(async () => (await spoken(page)).join(' ')).toContain('Connessione persa');
  await expect(page.getByRole('button', { name: 'Modalità vocale' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Aggiungi esercizio' })).toBeEnabled();
  await goOnline(context, page);
  await waitForSyncIdle(page, 45_000);
});
