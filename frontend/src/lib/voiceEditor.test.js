import { describe, expect, it, vi } from 'vitest';

import { matchAction } from './voiceActions.js';
import { createEditorActions } from './voiceEditor.js';

const bench = { id: 1, name: 'Bench Press', primary_tracking_type: 'reps', muscle_group: 'Chest' };
const incline = { id: 2, name: 'Incline Dumbbell Press', primary_tracking_type: 'reps', muscle_group: 'Chest' };
const bag = { id: 3, name: 'Heavy Bag', primary_tracking_type: 'duration', muscle_group: 'Boxing' };
let seq = 0;
const row = (values = {}, logged = true) => {
  seq += 1;
  return { clientKey: `k${seq}`, set_id: logged ? seq : undefined, reps: '', weight_kg: '', duration_seconds: '', distance_meters: '', ...values };
};
const block = (id, exercise, rows, planned_sets = null) => ({ workout_exercise_id: id, exercise, rows, planned_sets });

function setup(blocks, { currentId = null, history = [], rest = {}, rounds = null } = {}) {
  const undo = vi.fn();
  const page = {
    blocks: () => blocks,
    currentId: () => currentId,
    workout: () => ({ id: 9, date: '2026-12-28', started_at: '2026-12-28T10:00:00Z' }),
    history: () => history,
    rest: () => ({ length: 90, visible: false, left: 0, startFor: vi.fn(), stop: vi.fn(), ...rest }),
    rounds: () => rounds,
    roundConfig: (_, config) => ({ rounds: 3, work: 180, pause: 60, ...config }),
    startRounds: vi.fn(),
    stopRounds: vi.fn(),
    catalog: vi.fn(async () => [bench, bag]),
    addExercise: vi.fn(async (exercise) => block(99, exercise, [])),
    createExercise: vi.fn(async (name) => ({ name })),
    changeSet: vi.fn(async () => {}),
    recordRow: vi.fn(async (weId, key) => {
      const item = blocks.find((b) => b.workout_exercise_id === weId).rows.find((r) => r.clientKey === key);
      item.set_id = 500;
      return undo;
    }),
    removeSet: vi.fn(async () => undo),
    removeExercise: vi.fn(async () => undo),
    moveExercise: vi.fn(async () => {}),
  };
  const actions = createEditorActions({ locale: 'it-IT', page });
  const run = (text, context) => actions.run(matchAction(text), context);
  return { page, actions, run, undo };
}

describe('voice actions on the open workout', () => {
  it('knows the exercise being done, but never guesses one', () => {
    const blocks = [block(1, bench, [row({}, false)]), block(2, incline, [row({}, false)])];
    expect(setup(blocks).actions.currentName()).toBeNull();
    expect(setup(blocks, { currentId: 2 }).actions.currentName()).toBe('Incline Dumbbell Press');
    expect(setup([block(1, bench, [row({ reps: 8 })]), blocks[1]]).actions.currentName()).toBe('Bench Press');
    expect(setup([]).actions.currentName()).toBeNull();
  });

  it('corrects the last set, or the one named, and can go back', async () => {
    const first = row({ reps: 10, weight_kg: 60 });
    const last = row({ reps: 10, weight_kg: 60 });
    const { page, run } = setup([block(1, bench, [first, last, row({}, false)])], { currentId: 1 });
    const reply = await run('erano 8');
    expect(page.changeSet).toHaveBeenCalledWith(1, last.set_id, { reps: 8 });
    expect(reply.say).toBe('Corretta la serie 2: 8 ripetizioni a 60 chili.');
    await reply.undo();
    expect(page.changeSet).toHaveBeenLastCalledWith(1, last.set_id, { reps: 10 });
    await run('la prima serie di panca erano 12 a 62,5');
    expect(page.changeSet).toHaveBeenLastCalledWith(1, first.set_id, { reps: 12, weight_kg: 62.5 });
    expect((await run('la quinta serie erano 8')).say).toBe('Panca piana: la serie 5 non c\'è.');
    expect((await run("correggi l'ultima serie")).say).toContain('valore giusto');
  });

  it('refuses values that do not fit the exercise', async () => {
    const { page, run } = setup([block(1, bag, [row({ duration_seconds: 180 })])], { currentId: 1 });
    expect((await run('erano 8 a 60')).say).toContain('non va bene');
    expect((await run('erano 0')).say).toContain('non va bene');
    expect(page.changeSet).not.toHaveBeenCalled();
    expect((await run('erano 90 secondi')).say).toBe('Corretta la serie 1: 1 minuto e 30.');
  });

  it('asks before removing an exercise with logged sets', async () => {
    const { page, run, undo } = setup([
      block(1, bench, [row({ reps: 10 })]), block(2, incline, [row({}, false)]),
    ]);
    const asked = await run('togli la panca piana');
    expect(asked.say).toBe('Panca piana ha una serie registrata. Lo tolgo? Di\' sì o no.');
    expect(page.removeExercise).not.toHaveBeenCalled();
    expect(await asked.confirm()).toEqual({ say: 'Tolto Panca piana.', undo, removed: 'Bench Press' });
    expect((await run('togli incline')).say).toContain('Tolto');
    expect((await run('togli squat')).say).toBe('Non trovo squat in questo allenamento.');
  });

  it('does not guess between two exercises', async () => {
    const other = { ...bench, id: 8, name: 'Panca con pausa' };
    const { page, run } = setup([block(5, bag, []), block(1, bench, []), block(2, other, [])], { currentId: 5 });
    expect((await run('togli panca')).say).toContain('Ce n\'è più di uno');
    expect(page.removeExercise).not.toHaveBeenCalled();
  });

  it('logs the planned sets in order and tells what comes next', async () => {
    const { actions, page, undo } = setup([
      block(1, bench, [row({ reps: 10, weight_kg: 60 }), row({ reps: 10, weight_kg: 60 }, false)], 2),
      block(2, incline, [row({ reps: 12 }, false), row({ reps: 12 }, false)], 2),
    ], { currentId: 1 });
    expect(actions.restOverText(null)).toBe('Recupero finito. Panca piana, serie 2 di 2: 10 ripetizioni a 60 chili.');
    expect(actions.uncheckedText()).toBe('Restano 3 serie in programma.');
    const reply = await actions.recordPlanned();
    expect(page.recordRow).toHaveBeenCalledWith(1, expect.any(String));
    expect(reply.undo).toBe(undo);
    expect(reply.say).toMatch(/^Serie 2 di 2 registrata: 10 ripetizioni a 60 chili\. Prossimo: .*, 2 serie da 12 ripetizioni\.$/);
    expect((await actions.recordPlanned()).say).toContain('Serie 1 di 2');
    expect((await actions.recordPlanned()).say).toContain('Serie in programma finite');
    expect(await actions.recordPlanned()).toBeNull();
  });

  it('an extra exercise outside the scheda is not mistaken for a planned one', async () => {
    const { actions } = setup([
      block(1, bench, [row({ reps: 10 }, false)], 1), block(2, incline, [row({ reps: 12 })]),
    ], { currentId: 2 });
    expect(await actions.recordPlanned()).toBeNull(); // the session repeats the last set
  });

  it('answers questions', async () => {
    const history = [{
      id: 3, date: '2026-12-23', started_at: 'x',
      exercises: [{ exercise: bench, sets: [{ reps: 10, weight_kg: 60 }, { reps: 10, weight_kg: 60 }, { reps: 8, weight_kg: 62.5 }] }],
    }];
    const { run } = setup([block(1, bench, [row({ reps: 5 }), row({ reps: 5 }, false)], 2)], { history });
    expect((await run("quanto ho fatto l'ultima volta")).say)
      .toBe('Panca piana, 23 dicembre: 2 serie da 10 ripetizioni a 60 chili, poi 8 ripetizioni a 62,5 chili.');
    expect((await run("quanto ho fatto l'ultima volta di squat")).say).toContain('non trovo allenamenti');
    expect((await run('cosa manca')).say).toBe('Mancano: Panca piana, una serie.');
    expect((await run('cosa manca', { plan: { name: 'Back Squat', done: 1, total: 3 } })).say).toMatch(/^Mancano: .*, 2 serie\. Panca piana, una serie\.$/);
    expect((await run('quante serie ho fatto')).say).toBe('Una serie in un esercizio.');
  });

  it('drives the rest timer', async () => {
    const startFor = vi.fn();
    const stop = vi.fn();
    const idle = setup([], { rest: { startFor } });
    expect((await idle.run('recupero 2 minuti')).say).toBe('Recupero: 2 minuti.');
    expect(startFor).toHaveBeenLastCalledWith(120);
    await idle.run('pausa');
    expect(startFor).toHaveBeenLastCalledWith(90);
    expect((await idle.run('ferma il recupero')).say).toContain('Nessun recupero');
    expect(await idle.run('riprendi')).toBeNull();
    const busy = setup([], { rest: { visible: true, left: 40, startFor, stop } });
    expect((await busy.run('quanto manca')).say).toBe('Mancano 40 secondi.');
    await busy.run('altri 30 secondi');
    expect(startFor).toHaveBeenLastCalledWith(70);
    await busy.run('salta');
    expect(stop).toHaveBeenCalled();
  });

  it('drives the round timer', async () => {
    const { page, run } = setup([block(1, bench, [])]);
    expect((await run('avvia 5 round da 2 minuti con 30 secondi di pausa alla panca')).say).toContain('non è un esercizio a tempo');
    expect((await run('avvia i round')).say).toContain('Dimmi l\'esercizio');
    const reply = await run('avvia 5 round da 2 minuti con 30 secondi di pausa al sacco');
    expect(page.addExercise).toHaveBeenCalledWith(bag);
    expect(page.startRounds).toHaveBeenCalledWith(expect.objectContaining({ exercise: bag }), { rounds: 5, work: 120, pause: 30 });
    expect(reply.say).toContain('5 round da 2 minuti, pausa 30 secondi');
    const timer = { paused: false, over: false, left: 75, toggle: vi.fn(), next: vi.fn() };
    const going = setup([block(1, bag, [])], { rounds: timer });
    await going.run('pausa');
    await going.run('prossimo round');
    expect(timer.toggle).toHaveBeenCalledTimes(1);
    expect(timer.next).toHaveBeenCalledTimes(1);
    expect((await going.run('quanto manca')).say).toBe('Mancano 1 minuto e 15.');
    await going.run('ferma i round');
    expect(going.page.stopRounds).toHaveBeenCalled();
  });
});
