import { describe, expect, it, vi } from 'vitest';

import { createVoiceSession, describeSet } from './voiceSession.js';

const benchSet = (extra = {}) => ({
  type: 'record_set',
  workout_id: 7,
  exercise_query: 'Bench Press',
  reps: 10,
  weight_kg: '60.00',
  ...extra,
});

function ready(...payloads) {
  return {
    status: 'ready',
    confirmation_required: payloads.some((p) => p.type === 'finish_session'),
    commands: payloads.map((payload) => ({ type: payload.type, payload })),
  };
}

function setup({ interpret = [], execute, actions } = {}) {
  let setSeq = 100;
  const executed = [];
  const timers = [];
  const api = {
    interpret: vi.fn(async () => interpret.shift()),
    execute:
      execute ||
      vi.fn(async (commands) => {
        executed.push(commands);
        return {
          status: 'executed',
          results: commands.map((command) => {
            if (command.type === 'add_exercise') {
              return {
                type: 'add_exercise',
                status: 'executed',
                data: { id: 55, exercise: { name: 'Bench Press' } },
              };
            }
            if (command.type === 'record_set') {
              setSeq += 1;
              return {
                type: 'record_set',
                status: 'executed',
                data: {
                  id: setSeq,
                  workout_exercise_id: command.workout_exercise_id ?? 55,
                  reps: command.reps,
                },
              };
            }
            return { type: command.type, status: 'executed', data: { id: 7 } };
          }),
        };
      }),
    deleteSet: vi.fn(async () => null),
    deleteWorkoutExercise: vi.fn(async () => null),
  };
  const spoken = [];
  const onFinished = vi.fn();
  const onWorkoutChanged = vi.fn();
  const onConnectionLost = vi.fn();
  const session = createVoiceSession({
    workoutId: '7',
    locale: 'it-IT',
    api,
    actions,
    speak: async (text) => {
      spoken.push(text);
    },
    onFinished,
    onWorkoutChanged,
    onConnectionLost,
    timers: {
      setTimeout: (fn) => {
        timers.push(fn);
        return timers.length;
      },
      clearTimeout: (id) => {
        timers[id - 1] = null;
      },
    },
  });
  const fireTimers = async () => {
    const pending = timers.splice(0).filter(Boolean);
    pending.forEach((fn) => fn());
    await session.announce(''); // queued after the timer work: drains the queue
  };
  return { api, session, spoken, executed, onFinished, onWorkoutChanged, onConnectionLost, fireTimers, timers };
}

describe('describeSet', () => {
  it('speaks reps and weight in Italian with a decimal comma', () => {
    expect(describeSet({ reps: 10, weight_kg: '62.50' })).toBe('10 ripetizioni a 62,5 chili');
    expect(describeSet({ reps: 8 }, 'en-US')).toBe('8 reps');
  });
});

describe('voice session', () => {
  it('turns "3 serie" into a plan and logs one set per "fine serie"', async () => {
    const add = { type: 'add_exercise', query: 'Bench Press', workout_id: 7 };
    const ctx = setup({ interpret: [ready(add, benchSet(), benchSet(), benchSet())] });

    await ctx.session.handleTranscript('panca piana 3 serie da 10 a 60 kg');
    expect(ctx.executed).toEqual([[add]]); // only the exercise, no sets yet
    expect(ctx.session.snapshot().plan).toEqual({ name: 'Bench Press', done: 0, total: 3 });
    expect(ctx.spoken.at(-1)).toContain('3 serie da 10 ripetizioni a 60 chili');

    await ctx.session.handleTranscript('fine serie');
    expect(ctx.executed[1][0]).toMatchObject({ workout_exercise_id: 55, reps: 10 });
    expect(ctx.spoken.at(-1)).toBe('Serie 1 di 3 registrata.');

    await ctx.session.handleTranscript('fine serie');
    await ctx.session.handleTranscript('fine serie');
    expect(ctx.spoken.at(-1)).toBe('Serie 3 di 3 registrata. Panca piana: serie finite.');
    expect(ctx.session.snapshot().plan).toBeNull();
    expect(ctx.api.interpret).toHaveBeenCalledTimes(1);
  });

  it('logs a single set immediately', async () => {
    const ctx = setup({ interpret: [ready(benchSet({ workout_exercise_id: 55 }))] });
    await ctx.session.handleTranscript('panca 10 a 60');
    expect(ctx.executed).toHaveLength(1);
    expect(ctx.spoken.at(-1)).toBe('Serie registrata: 10 ripetizioni a 60 chili.');
    expect(ctx.onWorkoutChanged).toHaveBeenCalled();
  });

  it('undo deletes the last set and steps the plan back', async () => {
    const ctx = setup({
      interpret: [ready(benchSet({ workout_exercise_id: 55 }), benchSet({ workout_exercise_id: 55 }))],
    });
    await ctx.session.handleTranscript('panca 2 serie da 10 a 60');
    await ctx.session.handleTranscript('fine serie');
    expect(ctx.session.snapshot().plan.done).toBe(1);

    await ctx.session.handleTranscript('annulla');
    expect(ctx.api.deleteSet).toHaveBeenCalledWith(101);
    expect(ctx.session.snapshot().plan.done).toBe(0);
    expect(ctx.spoken.at(-1)).toBe('Annullato.');

    await ctx.session.handleTranscript('annulla');
    expect(ctx.spoken.at(-1)).toBe('Niente da annullare.');
  });

  it('undo of a plan removes the exercise it added', async () => {
    const add = { type: 'add_exercise', query: 'Bench Press', workout_id: 7 };
    const ctx = setup({ interpret: [ready(add, benchSet(), benchSet())] });
    await ctx.session.handleTranscript('panca 2 serie da 10 a 60');
    await ctx.session.handleTranscript('annulla');
    expect(ctx.api.deleteWorkoutExercise).toHaveBeenCalledWith(55);
    expect(ctx.session.snapshot().plan).toBeNull();
  });

  it('finishes the workout only after the countdown', async () => {
    const ctx = setup();
    await ctx.session.handleTranscript('fine allenamento');
    expect(ctx.session.snapshot().finishPending).toBe(true);
    expect(ctx.executed).toHaveLength(0);
    expect(ctx.spoken.at(-1)).toContain('annulla');

    await ctx.fireTimers();
    expect(ctx.executed).toEqual([[{ type: 'finish_session', workout_id: 7 }]]);
    expect(ctx.onFinished).toHaveBeenCalled();
  });

  it('"annulla" during the countdown keeps the workout open', async () => {
    const ctx = setup();
    await ctx.session.handleTranscript('fine allenamento');
    await ctx.session.handleTranscript('annulla');
    await ctx.fireTimers();
    expect(ctx.executed).toHaveLength(0);
    expect(ctx.onFinished).not.toHaveBeenCalled();
    expect(ctx.spoken.at(-1)).toBe("Ok, l'allenamento resta aperto.");
  });

  it('"sì" during the countdown finishes immediately', async () => {
    const ctx = setup();
    await ctx.session.handleTranscript('fine allenamento');
    await ctx.session.handleTranscript('sì');
    expect(ctx.onFinished).toHaveBeenCalled();
  });

  it('drops chatter without calling the assistant', async () => {
    const ctx = setup();
    await ctx.session.handleTranscript('hai visto la partita ieri');
    expect(ctx.api.interpret).not.toHaveBeenCalled();
    expect(ctx.session.snapshot().lastIgnored).toBe('hai visto la partita ieri');
  });

  it('asks to choose on ambiguity and re-interprets with the chosen exercise', async () => {
    const ctx = setup({
      interpret: [
        {
          status: 'needs_clarification',
          reason: 'exercise',
          candidates: [
            { id: 1, name: 'Bench Press' },
            { id: 2, name: 'Incline Bench Press' },
          ],
          commands: [],
        },
        ready(benchSet({ workout_exercise_id: 55 })),
      ],
    });
    await ctx.session.handleTranscript('panca 10 a 60');
    expect(ctx.spoken.at(-1)).toBe('Quale? 1: Panca piana. 2: Incline Bench Press.');
    await ctx.session.handleTranscript('il secondo');
    expect(ctx.api.interpret.mock.calls[1][0].text).toBe('panca 10 a 60 (Incline Bench Press)');
    expect(ctx.executed).toHaveLength(1);
  });

  describe('a set without the name of the exercise, with more exercises in the workout', () => {
    const which = (extra = {}) => ({
      status: 'needs_clarification',
      reason: 'workout_exercise',
      candidates: [
        { id: 55, exercise_name: 'Bench Press' },
        { id: 56, exercise_name: 'Deadlift' },
        { id: 57, exercise_name: 'Plank' },
        { id: 58, exercise_name: 'Back Squat' },
      ],
      commands: [],
      ...extra,
    });
    const doing = (name) => ({ currentName: () => name });

    it('goes to the exercise being done, and says which one', async () => {
      const ctx = setup({
        actions: { ...doing('Back Squat'), run: async () => null },
        interpret: [which(), ready(benchSet({ exercise_query: undefined, workout_exercise_id: 58 }))],
      });
      await ctx.session.handleTranscript('10 a 60');
      expect(ctx.api.interpret.mock.calls[1][0]).toMatchObject({ text: '10 a 60', focus_workout_exercise_id: 58 });
      expect(ctx.spoken).toEqual(['Squat. Serie registrata: 10 ripetizioni a 60 chili.']);
    });

    it('asks when nothing was done yet, then keeps the whole sentence', async () => {
      const set = benchSet({ exercise_query: undefined, workout_exercise_id: 56 });
      const ctx = setup({
        actions: { ...doing(null), run: async () => null },
        interpret: [which(), ready(set, set, set)],
      });
      await ctx.session.handleTranscript('3 serie da 10 a 60');
      expect(ctx.spoken.at(-1)).toContain('Quale?');
      await ctx.session.handleTranscript('due');
      expect(ctx.api.interpret.mock.calls[1][0]).toMatchObject({ text: '3 serie da 10 a 60', focus_workout_exercise_id: 56 });
      expect(ctx.session.snapshot().plan).toEqual({ name: 'Deadlift', done: 0, total: 3 });
    });

    it('still asks when the sentence names an exercise that is there twice', async () => {
      const ctx = setup({
        actions: { ...doing('Back Squat'), run: async () => null },
        interpret: [which({ commands: [{ type: 'record_set', payload: benchSet() }] })],
      });
      await ctx.session.handleTranscript('panca 10 a 60');
      expect(ctx.api.interpret).toHaveBeenCalledTimes(1);
      expect(ctx.spoken.at(-1)).toContain('Quale?');
    });
  });

  it('says in Italian why there is nothing to copy', async () => {
    const ctx = setup({
      interpret: [{ status: 'needs_clarification', reason: 'validation', message: 'No recorded set to copy from', commands: [] }],
    });
    await ctx.session.handleTranscript('altra serie');
    expect(ctx.spoken).toEqual(['Nessuna serie da copiare.']);
  });

  it('"fine serie" without a plan repeats the last set via the assistant', async () => {
    const ctx = setup({
      interpret: [
        ready(benchSet({ workout_exercise_id: 55 })),
        ready(benchSet({ workout_exercise_id: 55 })),
      ],
    });
    await ctx.session.handleTranscript('panca 10 a 60');
    await ctx.session.handleTranscript('fine serie');
    const payload = ctx.api.interpret.mock.calls[1][0];
    expect(payload).toMatchObject({ text: 'altra serie', focus_workout_exercise_id: 55 });
  });

  it('reports a lost connection', async () => {
    const ctx = setup();
    ctx.api.interpret.mockRejectedValueOnce(
      Object.assign(new Error('Network Error'), { isNetworkError: true })
    );
    await ctx.session.handleTranscript('panca 10 a 60');
    expect(ctx.onConnectionLost).toHaveBeenCalled();
    expect(ctx.spoken.at(-1)).toContain('Connessione persa');
  });

  it('speaks the server explanation for an exercise not in the catalog', async () => {
    const ctx = setup({
      interpret: [
        { status: 'unknown', message: "Non trovo squat tra i tuoi esercizi. Aggiungilo prima nell'app." },
        { status: 'unknown', message: 'I could not understand that command' },
      ],
    });
    await ctx.session.handleTranscript('squat 3 serie da 8 a 100');
    expect(ctx.spoken.at(-1)).toBe("Non trovo squat tra i tuoi esercizi. Aggiungilo prima nell'app.");
    await ctx.session.handleTranscript('boh 3 cose');
    expect(ctx.spoken.at(-1)).toBe('Non ho capito.');
  });

  it('refuses session-level commands by voice', async () => {
    const ctx = setup({ interpret: [ready({ type: 'start_template', query: 'Push' })] });
    await ctx.session.handleTranscript('inizia scheda push day 1');
    expect(ctx.executed).toHaveLength(0);
    expect(ctx.spoken.at(-1)).toBe('Questo comando va fatto dallo schermo.');
  });
});

describe('voice session with actions', () => {
  const fakeActions = (extra = {}) => ({
    run: vi.fn(async () => null),
    recordPlanned: vi.fn(async () => null),
    uncheckedText: () => '',
    createExercise: vi.fn(async (name) => `Creato ${name}.`),
    ...extra,
  });

  it('runs an action without asking the server, and "annulla" reverts it', async () => {
    const undo = vi.fn(async () => {});
    const actions = fakeActions({ run: vi.fn(async () => ({ say: 'Corretta.', undo })) });
    const { session, api, spoken } = setup({ actions });
    await session.handleTranscript('erano 8');
    expect(actions.run).toHaveBeenCalledWith(expect.objectContaining({ type: 'fix_set' }), { plan: null });
    expect(api.interpret).not.toHaveBeenCalled();
    await session.handleTranscript('annulla');
    expect(undo).toHaveBeenCalledTimes(1);
    expect(spoken).toEqual(['Corretta.', 'Annullato.']);
  });

  it('waits for a yes before something important', async () => {
    const confirm = vi.fn(async () => ({ say: 'Tolto.' }));
    const actions = fakeActions({ run: vi.fn(async () => ({ say: 'Lo tolgo?', confirm })) });
    const { session, spoken } = setup({ actions });
    await session.handleTranscript('togli la panca');
    await session.handleTranscript('no');
    expect(confirm).not.toHaveBeenCalled();
    await session.handleTranscript('sì');
    expect(confirm).not.toHaveBeenCalled(); // the question is gone
    await session.handleTranscript('togli la panca');
    await session.handleTranscript('sì');
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(spoken.at(-1)).toBe('Tolto.');
  });

  it('"fine serie" follows the scheda when there is no spoken plan', async () => {
    const actions = fakeActions({ recordPlanned: vi.fn(async () => ({ say: 'Serie 1 di 3 registrata.' })) });
    const { session, api, spoken } = setup({ actions });
    await session.handleTranscript('fine serie');
    expect(spoken).toEqual(['Serie 1 di 3 registrata.']);
    expect(api.execute).not.toHaveBeenCalled();
  });

  it('offers to create an unknown exercise, then repeats the command', async () => {
    const missing = { status: 'unknown', reason: 'exercise_not_found', message: 'Non trovo', candidates: [{ name: 'panca strana' }] };
    const actions = fakeActions();
    const { session, api, spoken, executed } = setup({ actions, interpret: [missing, ready(benchSet()), missing] });
    await session.handleTranscript('panca strana 10 a 60');
    expect(spoken.at(-1)).toContain('Lo creo?');
    await session.handleTranscript('sì');
    expect(actions.createExercise).toHaveBeenCalledWith('panca strana', 'reps');
    expect(api.interpret).toHaveBeenCalledTimes(2);
    expect(executed).toHaveLength(1);
    await session.handleTranscript('panca strana 3 serie da un minuto');
    await session.handleTranscript('no');
    expect(actions.createExercise).toHaveBeenCalledTimes(1);
  });

  it('stays silent when the words make no sense now', async () => {
    const { session, spoken } = setup({ actions: fakeActions() });
    await session.handleTranscript('riprendi');
    expect(spoken).toEqual([]);
    expect(session.snapshot().lastIgnored).toBe('riprendi');
  });

  it('warns about sets left before closing', async () => {
    const { session, spoken } = setup({ actions: fakeActions({ uncheckedText: () => 'Restano 2 serie in programma.' }) });
    await session.handleTranscript('fine allenamento');
    expect(spoken[0]).toMatch(/^Restano 2 serie in programma\. Chiudo l'allenamento/);
  });
});
