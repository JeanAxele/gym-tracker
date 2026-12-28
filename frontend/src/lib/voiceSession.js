// Hands-free workout session controller (no browser APIs, fully injectable).
//
// Transcript routing, in order:
//   1. pending "finish workout" countdown  → annulla / no cancels, sì confirms now
//   2. pending clarification               → "uno" / "due" / "tre" picks a candidate
//   3. local fixed commands (no LLM)       → fine serie, annulla, fine allenamento, stop voce
//   4. keyword gate                        → chatter without numbers/gym words is dropped
//   5. existing assistant (/interpret)     → commands
//
// Plans: when the assistant returns 2+ record_set for the same exercise
// ("panca piana 3 serie da 10 a 60 kg") the sets are NOT written at once: any
// add_exercise runs now, the sets become a plan and each "fine serie" writes
// the next one. A single set is written immediately.
//
// Undo covers only the last action: it deletes the sets / exercise it created
// (existing DELETE endpoints) and restores the previous plan. Finishing the
// workout cannot be undone server-side, so it runs after a spoken countdown.

import { exerciseNameLabel } from './exerciseNames.js';
import { serverMessage } from './serverMessages.js';
import {
  applyClarification,
  candidateLabel,
  commandPayloads,
  interpretPayload,
} from './assistant.js';
import {
  looksLikeWorkoutCommand,
  matchChoice,
  matchLocalCommand,
  normalizeUtterance,
} from './voiceCommands.js';

export const FINISH_DELAY_MS = 5000;
const MAX_CHOICES = 3;

function lang(locale) {
  return String(locale || '').toLowerCase().startsWith('en') ? 'en' : 'it';
}

function formatNumber(value, l) {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  const text = String(Math.round(n * 100) / 100);
  return l === 'it' ? text.replace('.', ',') : text;
}

export function describeSet(payload, locale = 'it-IT') {
  const l = lang(locale);
  const parts = [];
  if (payload?.reps != null) parts.push(`${payload.reps} ${l === 'it' ? 'ripetizioni' : 'reps'}`);
  if (payload?.weight_kg != null) {
    parts.push(`${formatNumber(payload.weight_kg, l)} ${l === 'it' ? 'chili' : 'kilos'}`);
  }
  if (payload?.duration_seconds != null) {
    parts.push(`${payload.duration_seconds} ${l === 'it' ? 'secondi' : 'seconds'}`);
  }
  if (payload?.distance_meters != null) {
    parts.push(`${payload.distance_meters} ${l === 'it' ? 'metri' : 'meters'}`);
  }
  return parts.join(l === 'it' ? ' a ' : ' at ');
}

const TEXT = {
  it: {
    started: 'Modalità vocale attiva.',
    stopped: 'Modalità vocale disattivata.',
    idle: 'Nessun comando da dieci minuti, spengo la modalità vocale.',
    notUnderstood: 'Non ho capito.',
    nothingToUndo: 'Niente da annullare.',
    undone: 'Annullato.',
    nothingPending: 'Non c\'è niente da confermare.',
    clarificationDropped: 'Ok, lascio stare.',
    finishCountdown: 'Chiudo l\'allenamento tra 5 secondi. Di\' annulla per fermarlo.',
    finishCancelled: 'Ok, l\'allenamento resta aperto.',
    finished: 'Allenamento chiuso.',
    unsupported: 'Questo comando va fatto dallo schermo.',
    connectionLost: 'Connessione persa. Modalità vocale disattivata, continua a mano.',
    noPlan: 'Nessuna serie in programma. Di\' per esempio: panca piana 3 serie da 10 a 60 chili.',
    added: (name) => `Aggiunto ${exerciseNameLabel(name, 'it')}.`,
    logged: (desc) => (desc ? `Serie registrata: ${desc}.` : 'Serie registrata.'),
    plan: (name, n, desc) =>
      `${exerciseNameLabel(name, 'it')}: ${n} serie${desc ? ` da ${desc}` : ''}. Di' fine serie dopo ogni serie.`,
    planStep: (i, total) => `Serie ${i} di ${total} registrata.`,
    planDone: (name) => `${exerciseNameLabel(name, 'it')}: serie finite.`,
    choose: (options) =>
      `Quale? ${options.map((label, i) => `${i + 1}: ${exerciseNameLabel(label, 'it')}`).join('. ')}.`,
    error: (msg) => (msg ? `Errore: ${String(serverMessage(msg, 'it')).replace(/\.$/, '')}.` : 'Qualcosa è andato storto.'),
    another: 'altra serie',
  },
  en: {
    started: 'Voice mode on.',
    stopped: 'Voice mode off.',
    idle: 'No commands for ten minutes, turning voice mode off.',
    notUnderstood: 'Sorry, I did not get that.',
    nothingToUndo: 'Nothing to undo.',
    undone: 'Undone.',
    nothingPending: 'Nothing to confirm.',
    clarificationDropped: 'Ok, never mind.',
    finishCountdown: 'Finishing the workout in 5 seconds. Say undo to stop.',
    finishCancelled: 'Ok, the workout stays open.',
    finished: 'Workout finished.',
    unsupported: 'Please do that from the screen.',
    connectionLost: 'Connection lost. Voice mode off, continue by hand.',
    noPlan: 'No sets planned. Say for example: bench press 3 sets of 10 at 60 kilos.',
    added: (name) => `Added ${name}.`,
    logged: (desc) => (desc ? `Set logged: ${desc}.` : 'Set logged.'),
    plan: (name, n, desc) =>
      `${name}: ${n} sets${desc ? ` of ${desc}` : ''}. Say set done after each set.`,
    planStep: (i, total) => `Set ${i} of ${total} logged.`,
    planDone: (name) => `${name} done.`,
    choose: (options) =>
      `Which one? ${options.map((label, i) => `${i + 1}: ${label}`).join('. ')}.`,
    error: (msg) => (msg ? `Error: ${msg}.` : 'Something went wrong.'),
    another: 'another set',
  },
};

// What to say, shown on screen in the language the microphone listens to.
export const voicePhrases = (locale) =>
  lang(locale) === 'en' ? { setDone: 'set done', undo: 'undo' } : { setDone: 'fine serie', undo: 'annulla' };

export function voiceText(locale) {
  return TEXT[lang(locale)];
}

function setTarget(command) {
  if (command.workout_exercise_id != null) return `we:${command.workout_exercise_id}`;
  return `q:${normalizeUtterance(command.exercise_query || '')}`;
}

function sameSets(sets) {
  const first = describeSet(sets[0]);
  return sets.every((item) => describeSet(item) === first);
}

const isExecuted = (row) => row?.status === 'executed';

export function createVoiceSession({
  workoutId,
  locale = 'it-IT',
  api,
  speak = async () => {},
  onChange,
  onWorkoutChanged,
  onFinished,
  onConnectionLost,
  onStopRequested,
  getExerciseNames = () => [],
  timers = { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (t) => clearTimeout(t) },
  finishDelayMs = FINISH_DELAY_MS,
}) {
  const t = voiceText(locale);
  const wid = Number(workoutId);

  const state = {
    busy: false,
    plan: null, // { name, sets: [payload], next }
    lastAction: null, // { setIds, weIds, planBefore }
    finishPending: false,
    finishTimer: null,
    clarification: null, // { reason, candidates, labels, commands, text }
    lastWeId: null,
    lastHeard: '',
    lastSpoken: '',
    lastIgnored: '',
    disposed: false,
  };

  let chain = Promise.resolve();
  const serial = (fn) => {
    const run = chain.then(fn, fn);
    chain = run.catch(() => {});
    return run;
  };

  const snapshot = () => ({
    busy: state.busy,
    plan: state.plan
      ? { name: state.plan.name, done: state.plan.next, total: state.plan.sets.length }
      : null,
    finishPending: state.finishPending,
    choices: state.clarification ? state.clarification.labels : null,
    canUndo: Boolean(state.lastAction),
    lastHeard: state.lastHeard,
    lastSpoken: state.lastSpoken,
    lastIgnored: state.lastIgnored,
  });
  const emit = () => onChange?.(snapshot());

  const say = async (text) => {
    if (!text || state.disposed) return;
    state.lastSpoken = text;
    emit();
    try {
      await speak(text);
    } catch {
      /* TTS is best effort: the text is also on screen */
    }
  };

  const changed = () => {
    try {
      onWorkoutChanged?.();
    } catch {
      /* UI refresh failure must not break the voice flow */
    }
  };

  const executedIds = (res) => {
    const setIds = [];
    const weIds = [];
    for (const row of res?.results || []) {
      if (!isExecuted(row) || !row.data) continue;
      if (row.type === 'record_set') {
        setIds.push(row.data.id);
        if (row.data.workout_exercise_id) state.lastWeId = row.data.workout_exercise_id;
      }
      if (row.type === 'add_exercise') {
        weIds.push(row.data.id);
        state.lastWeId = row.data.id;
      }
    }
    return { setIds, weIds };
  };

  // ---- execution ----------------------------------------------------------

  const executeNow = async (commands) => {
    const res = await api.execute(commands);
    const { setIds, weIds } = executedIds(res);
    if (setIds.length || weIds.length) {
      state.lastAction = { setIds, weIds, planBefore: state.plan };
      changed();
    }
    if (res?.status !== 'executed') {
      await say(t.error(res?.message));
      return false;
    }
    const parts = (res.results || []).map((row, index) => {
      if (row.type === 'add_exercise') {
        return t.added(row.data?.exercise?.name || commands[index]?.query || '');
      }
      if (row.type === 'record_set') return t.logged(describeSet(commands[index], locale));
      return '';
    });
    await say(parts.filter(Boolean).join(' '));
    return true;
  };

  const createPlan = async (adds, sets) => {
    const planBefore = state.plan;
    let weId = sets[0].workout_exercise_id ?? null;
    let name = sets[0].exercise_query || adds[0]?.query || '';
    const weIds = [];
    if (adds.length) {
      const res = await api.execute(adds);
      const added = (res?.results || []).find(
        (row) => row.type === 'add_exercise' && isExecuted(row)
      );
      if (res?.status !== 'executed' || !added) {
        await say(t.error(res?.message));
        return;
      }
      weId = added.data.id;
      name = added.data.exercise?.name || name;
      weIds.push(weId);
      changed();
    }
    state.plan = {
      name,
      sets: sets.map((item) => (weId ? { ...item, workout_exercise_id: weId } : item)),
      next: 0,
    };
    if (weId) state.lastWeId = weId;
    state.lastAction = { setIds: [], weIds, planBefore };
    const desc = sameSets(sets) ? describeSet(sets[0], locale) : '';
    await say(t.plan(name, sets.length, desc));
  };

  const runCommands = async (commands) => {
    if (commands.some((item) => ['create_session', 'start_template'].includes(item.type))) {
      await say(t.unsupported);
      return;
    }
    const finish = commands.filter((item) => item.type === 'finish_session');
    const others = commands.filter((item) => item.type !== 'finish_session');
    const adds = others.filter((item) => item.type === 'add_exercise');
    const sets = others.filter((item) => item.type === 'record_set');

    let ok = true;
    if (sets.length >= 2 && new Set(sets.map(setTarget)).size === 1) {
      await createPlan(adds, sets);
    } else if (others.length) {
      ok = await executeNow(others);
    }
    if (finish.length && ok) await startFinish();
  };

  const interpretAndRun = async (text, focus = null) => {
    const data = await api.interpret(
      interpretPayload({ text, workoutId: wid, focusWorkoutExerciseId: focus, locale })
    );
    if (data?.status === 'ready') {
      await runCommands(commandPayloads(data));
      return;
    }
    if (data?.status === 'needs_clarification') {
      const candidates = (data.candidates || []).slice(0, MAX_CHOICES);
      if (!candidates.length) {
        await say(data.message || t.notUnderstood);
        return;
      }
      const labels = candidates.map((item) => candidateLabel(data.reason, item));
      state.clarification = {
        reason: data.reason,
        candidates,
        labels,
        commands: commandPayloads(data),
        text,
      };
      emit();
      await say(t.choose(labels));
      return;
    }
    if (data?.status === 'unknown') {
      // The rule interpreter explains *why* (e.g. "Non trovo squat tra i tuoi
      // esercizi"); the generic server default stays the short local phrase.
      const specific = data.message && !/could not understand/i.test(data.message);
      await say(specific ? data.message : t.notUnderstood);
      return;
    }
    await say(t.error(data?.message));
  };

  const resolveClarification = async (index) => {
    const pending = state.clarification;
    state.clarification = null;
    emit();
    const candidate = pending.candidates[index];
    if (pending.reason === 'exercise') {
      // The interpret clarification only returns the blocked command, so a
      // multi-set phrase would lose its sets: re-ask with the exact name.
      await interpretAndRun(`${pending.text} (${candidate.name})`);
      return;
    }
    await runCommands(applyClarification(pending.commands, pending.reason, candidate));
  };

  // ---- local commands -----------------------------------------------------

  const finishSet = async () => {
    const plan = state.plan;
    if (!plan) {
      if (state.lastWeId) {
        // No plan: "fine serie" = one more set like the last one.
        await interpretAndRun(t.another, state.lastWeId);
        return;
      }
      await say(t.noPlan);
      return;
    }
    const command = plan.sets[plan.next];
    const res = await api.execute([command]);
    const row = res?.results?.[0];
    if (res?.status !== 'executed' || !isExecuted(row)) {
      await say(t.error(res?.message));
      return;
    }
    const weId = row.data?.workout_exercise_id ?? command.workout_exercise_id ?? null;
    const next = plan.next + 1;
    state.lastAction = { setIds: [row.data.id], weIds: [], planBefore: plan };
    if (weId) state.lastWeId = weId;
    state.plan =
      next >= plan.sets.length
        ? null
        : {
            ...plan,
            next,
            sets: plan.sets.map((item) =>
              weId && item.workout_exercise_id == null
                ? { ...item, workout_exercise_id: weId }
                : item
            ),
          };
    changed();
    let message = t.planStep(next, plan.sets.length);
    if (!state.plan) message += ` ${t.planDone(plan.name)}`;
    await say(message);
  };

  const undo = async () => {
    const action = state.lastAction;
    if (!action) {
      await say(t.nothingToUndo);
      return;
    }
    state.lastAction = null;
    for (const id of action.setIds) await api.deleteSet(id);
    for (const id of action.weIds) await api.deleteWorkoutExercise(id);
    state.plan = action.planBefore;
    if (action.setIds.length || action.weIds.length) changed();
    await say(t.undone);
  };

  const clearFinishTimer = () => {
    if (state.finishTimer != null) timers.clearTimeout(state.finishTimer);
    state.finishTimer = null;
  };

  const finishNow = async () => {
    clearFinishTimer();
    if (!state.finishPending) return;
    state.finishPending = false;
    emit();
    const res = await api.execute([{ type: 'finish_session', workout_id: wid }]);
    const row = res?.results?.[0];
    if (res?.status !== 'executed' || !isExecuted(row)) {
      await say(t.error(res?.message));
      return;
    }
    state.plan = null;
    state.lastAction = null;
    await say(t.finished);
    onFinished?.();
  };

  const cancelFinish = async () => {
    clearFinishTimer();
    state.finishPending = false;
    emit();
    await say(t.finishCancelled);
  };

  async function startFinish() {
    if (state.finishPending) return;
    state.finishPending = true;
    emit();
    await say(t.finishCountdown);
    // Countdown starts after the warning is spoken (the mic is paused while
    // the app talks, so "annulla" can only be heard afterwards).
    if (!state.finishPending || state.disposed) return;
    state.finishTimer = timers.setTimeout(() => {
      state.finishTimer = null;
      serial(() => guarded(finishNow));
    }, finishDelayMs);
  }

  // ---- routing ------------------------------------------------------------

  const route = async (text) => {
    const local = matchLocalCommand(text);

    if (state.finishPending) {
      if (local?.type === 'undo' || local?.type === 'no') return cancelFinish();
      if (local?.type === 'yes' || local?.type === 'finish_workout') return finishNow();
      // Anything else: the user is still training.
      clearFinishTimer();
      state.finishPending = false;
      emit();
    }

    if (state.clarification) {
      const index = matchChoice(text, state.clarification.candidates.length);
      if (index != null) return resolveClarification(index);
      state.clarification = null;
      emit();
      if (local?.type === 'undo' || local?.type === 'no') return say(t.clarificationDropped);
    }

    if (local) {
      if (local.type === 'undo') return undo();
      if (local.type === 'finish_set') return finishSet();
      if (local.type === 'finish_workout') return startFinish();
      if (local.type === 'stop_voice') return onStopRequested?.();
      return say(t.nothingPending); // yes / no with nothing pending
    }

    if (!looksLikeWorkoutCommand(text, getExerciseNames())) {
      state.lastIgnored = text;
      emit();
      return undefined;
    }
    return interpretAndRun(text);
  };

  async function guarded(fn) {
    if (state.disposed) return;
    state.busy = true;
    emit();
    try {
      await fn();
    } catch (err) {
      if (err?.isNetworkError) {
        await say(t.connectionLost);
        onConnectionLost?.();
      } else {
        await say(t.error(err?.message));
      }
    } finally {
      state.busy = false;
      emit();
    }
  }

  return {
    handleTranscript(text) {
      const trimmed = String(text || '').trim();
      if (!trimmed) return Promise.resolve();
      return serial(() =>
        guarded(async () => {
          state.lastHeard = trimmed;
          state.lastIgnored = '';
          emit();
          await route(trimmed);
        })
      );
    },
    announce(text) {
      return serial(() => say(text));
    },
    snapshot,
    dispose() {
      state.disposed = true;
      clearFinishTimer();
    },
  };
}
