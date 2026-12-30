// What voice mode can do inside an open workout, besides logging sets: correct, remove,
// move, drive the two timers and answer questions. No React and no browser here: the
// page gives the data and the operations, this file decides what to do and what to say.
//
// Every handler returns { say, undo?, confirm? }, or null when the words mean nothing in
// this moment ("riprendi" with no timer running): the caller then stays silent.

import { exerciseNameLabel } from './exerciseNames.js';
import { lastSession } from './history.js';
import { hasPrimaryValue, setRowError, showsField, trackingOf } from './tracking.js';
import { describeSet, voiceLang } from './voiceSession.js';
import { normalizeUtterance } from './voiceCommands.js';

const TEXT = {
  it: {
    noExercise: 'Non c\'è ancora nessun esercizio.',
    notHere: (q) => `Non trovo ${q} in questo allenamento.`,
    unknownExercise: (q) => `Non trovo ${q} tra i tuoi esercizi.`,
    many: (names) => `Ce n'è più di uno: ${names.join(', ')}. Di' il nome completo.`,
    noSets: (name) => `${name}: nessuna serie registrata.`,
    noSet: (n, name) => `${name}: la serie ${n} non c'è.`,
    whichValue: 'Dimmi il valore giusto. Per esempio: erano 8 a 60 chili.',
    wrongValue: 'Questo valore non va bene per questo esercizio.',
    fixed: (n, desc) => `Corretta la serie ${n}: ${desc}.`,
    setRemoved: (n, name) => `Tolta la serie ${n} di ${name}.`,
    askRemove: (name, n) => `${name} ha ${n === 1 ? 'una serie registrata' : `${n} serie registrate`}. Lo tolgo? Di' sì o no.`,
    removed: (name) => `Tolto ${name}.`,
    moved: (name, n) => `${name} ora è il numero ${n}.`,
    recorded: (n, total, desc) => `Serie ${n} di ${total} registrata: ${desc}.`,
    next: (name, n, desc) => `Prossimo: ${name}, ${n === 1 ? 'una serie' : `${n} serie`} da ${desc}.`,
    allDone: 'Serie in programma finite. Di\' fine allenamento per chiudere.',
    nothingPlanned: 'Nessuna serie in programma.',
    left: (name, n) => `${name}, ${n === 1 ? 'una serie' : `${n} serie`}`,
    leftIntro: 'Mancano:',
    unchecked: (n) => (n === 1 ? 'Resta una serie in programma.' : `Restano ${n} serie in programma.`),
    done: (n, e) => (n === 0 ? 'Ancora nessuna serie.' : `${n === 1 ? 'Una serie' : `${n} serie`} in ${e === 1 ? 'un esercizio' : `${e} esercizi`}.`),
    never: (name) => `${name}: non trovo allenamenti precedenti.`,
    last: (name, date, sets) => `${name}, ${date}: ${sets}.`,
    group: (n, desc) => (n === 1 ? desc : `${n} serie da ${desc}`),
    then: ', poi ',
    rest: (time) => `Recupero: ${time}.`,
    restStopped: 'Recupero fermato.',
    restLeft: (time) => `Mancano ${time}.`,
    noRest: 'Nessun recupero in corso.',
    restOver: 'Recupero finito.',
    ready: (name, n, total, desc) => `${name}, serie ${n} di ${total}: ${desc}.`,
    rounds: (name, c, work, rest) => `${name}: ${c.rounds} round da ${work}${c.pause ? `, pausa ${rest}` : ''}. Si parte tra 10 secondi.`,
    roundsOnlyTime: (name) => `${name} non è un esercizio a tempo: il timer a round non si può usare.`,
    noTimed: 'Dimmi l\'esercizio. Per esempio: avvia 3 round da 3 minuti al sacco.',
    paused: 'In pausa.',
    resumed: 'Si riparte.',
    roundsStopped: 'Timer chiuso.',
    roundsOver: 'Round finiti. Li ho salvati come serie.',
    alreadyHere: 'Sei già in un allenamento. Per aprirne un altro, di\' prima fine allenamento.',
    greeting: 'Dimmi il primo esercizio, per esempio: panca piana 3 serie da 10 a 60 chili.',
    created: (name) => `Creato ${name}.`,
    help: 'Puoi dire: fine serie, erano 8 a 60, togli l\'ultima serie, recupero 2 minuti, cosa manca, quanto ho fatto l\'ultima volta, annulla, fine allenamento.',
    today: 'oggi',
  },
  en: {
    noExercise: 'There are no exercises yet.',
    notHere: (q) => `I can't find ${q} in this workout.`,
    unknownExercise: (q) => `I can't find ${q} in your exercises.`,
    many: (names) => `There is more than one: ${names.join(', ')}. Say the full name.`,
    noSets: (name) => `${name}: no sets logged.`,
    noSet: (n, name) => `${name}: there is no set ${n}.`,
    whichValue: 'Tell me the right value. For example: it was 8 at 60 kilos.',
    wrongValue: 'That value does not work for this exercise.',
    fixed: (n, desc) => `Set ${n} is now ${desc}.`,
    setRemoved: (n, name) => `Removed set ${n} of ${name}.`,
    askRemove: (name, n) => `${name} has ${n === 1 ? 'one logged set' : `${n} logged sets`}. Remove it? Say yes or no.`,
    removed: (name) => `Removed ${name}.`,
    moved: (name, n) => `${name} is now number ${n}.`,
    recorded: (n, total, desc) => `Set ${n} of ${total} logged: ${desc}.`,
    next: (name, n, desc) => `Next: ${name}, ${n === 1 ? 'one set' : `${n} sets`} of ${desc}.`,
    allDone: 'All planned sets are done. Say finish workout to close it.',
    nothingPlanned: 'No planned sets.',
    left: (name, n) => `${name}, ${n === 1 ? 'one set' : `${n} sets`}`,
    leftIntro: 'Still to do:',
    unchecked: (n) => (n === 1 ? 'One planned set is not done.' : `${n} planned sets are not done.`),
    done: (n, e) => (n === 0 ? 'No sets yet.' : `${n === 1 ? 'One set' : `${n} sets`} in ${e === 1 ? 'one exercise' : `${e} exercises`}.`),
    never: (name) => `${name}: no earlier workouts found.`,
    last: (name, date, sets) => `${name}, ${date}: ${sets}.`,
    group: (n, desc) => (n === 1 ? desc : `${n} sets of ${desc}`),
    then: ', then ',
    rest: (time) => `Rest: ${time}.`,
    restStopped: 'Rest stopped.',
    restLeft: (time) => `${time} left.`,
    noRest: 'No rest running.',
    restOver: 'Rest over.',
    ready: (name, n, total, desc) => `${name}, set ${n} of ${total}: ${desc}.`,
    rounds: (name, c, work, rest) => `${name}: ${c.rounds} rounds of ${work}${c.pause ? `, rest ${rest}` : ''}. Starting in 10 seconds.`,
    roundsOnlyTime: (name) => `${name} is not a timed exercise, so the round timer does not apply.`,
    noTimed: 'Tell me the exercise. For example: start 3 rounds of 3 minutes on heavy bag.',
    paused: 'Paused.',
    resumed: 'Resuming.',
    roundsStopped: 'Timer closed.',
    roundsOver: 'Rounds done. I saved them as sets.',
    alreadyHere: 'You are already in a workout. Say finish workout before opening another one.',
    greeting: 'Tell me the first exercise, for example: bench press 3 sets of 10 at 60 kilos.',
    created: (name) => `Created ${name}.`,
    help: 'You can say: set done, it was 8 at 60, remove the last set, rest 2 minutes, what is left, what did I do last time, undo, finish workout.',
    today: 'today',
  },
};

const FIELD = { reps: 'reps', duration: 'duration_seconds', distance: 'distance_meters' };
const MAX_ROUNDS = 20;

export function describeSeconds(seconds, locale) {
  return describeSet({ duration_seconds: seconds }, locale);
}

const labelsOf = (exercise) => [
  exercise.name, exerciseNameLabel(exercise.name, 'it'),
  ...(exercise.synonyms || []).map((item) => item.synonym ?? item),
].map(normalizeUtterance);

/** Exercises whose name fits the spoken words. An exact name wins over partial ones. */
export function findExercises(list, query) {
  const wanted = normalizeUtterance(query);
  if (!wanted) return [];
  const exact = list.filter((exercise) => labelsOf(exercise).includes(wanted));
  if (exact.length) return exact;
  const words = wanted.split(' ');
  return list.filter((exercise) =>
    labelsOf(exercise).some((label) => words.every((word) => label.split(' ').some((part) => part.startsWith(word)))));
}

export function createEditorActions({ locale, page }) {
  const t = TEXT[voiceLang(locale)];
  const nameOf = (exercise) => exerciseNameLabel(exercise?.name, voiceLang(locale)) || '';
  const describe = (row) => {
    const value = (field) => (row[field] === '' || row[field] == null ? null : Number(row[field]));
    return describeSet({
      reps: value('reps'), weight_kg: value('weight_kg') || null,
      duration_seconds: value('duration_seconds'), distance_meters: value('distance_meters'),
    }, locale);
  };
  const time = (seconds) => describeSeconds(seconds, locale);

  const recordedOf = (block) => block.rows.filter((row) => row.set_id);
  const plannedOf = (block) => {
    const { primary } = trackingOf(block.exercise);
    return block.rows.filter((row) => !row.set_id && hasPrimaryValue(row, primary));
  };

  // The exercise being done: the one of the last set logged or exercise added.
  const current = () => {
    const blocks = page.blocks();
    return blocks.find((block) => block.workout_exercise_id === page.currentId())
      ?? blocks.findLast((block) => recordedOf(block).length > 0)
      ?? blocks[0] ?? null;
  };

  const pick = (query) => {
    if (!query) {
      const block = current();
      return block ? { block } : { say: t.noExercise };
    }
    const blocks = page.blocks();
    const names = findExercises(blocks.map((block) => block.exercise), query);
    if (!names.length) return { say: t.notHere(query) };
    const hits = blocks.filter((block) => names.includes(block.exercise));
    if (hits.length === 1) return { block: hits[0] };
    if (hits.includes(current())) return { block: current() };
    return { say: t.many(hits.map((block) => nameOf(block.exercise))) };
  };

  // "la seconda serie" → that logged row, with its spoken number.
  const pickSet = (action) => {
    const { block, say } = pick(action.query);
    if (say) return { say };
    const rows = recordedOf(block);
    if (!rows.length) return { say: t.noSets(nameOf(block.exercise)) };
    const position = action.set === 'last' ? rows.length - 1 : action.set;
    if (!rows[position]) return { say: t.noSet(position + 1, nameOf(block.exercise)) };
    return { block, row: rows[position], number: position + 1 };
  };

  // First exercise with planned sets still to do, from the current one on.
  const nextPlanned = () => {
    const blocks = page.blocks();
    const from = Math.max(0, blocks.indexOf(current()));
    const block = [...blocks.slice(from), ...blocks.slice(0, from)].find((item) => plannedOf(item).length > 0);
    return block ? { block, rows: plannedOf(block) } : null;
  };

  const lastTime = ({ query }) => {
    const workout = page.workout();
    const history = page.history();
    let exercise = current()?.exercise;
    if (query) {
      const known = new Map();
      for (const item of [...page.blocks(), ...history.flatMap((row) => row.exercises || [])]) {
        if (item.exercise) known.set(item.exercise.id, item.exercise);
      }
      const hits = findExercises([...known.values()], query);
      if (!hits.length) return { say: t.never(query) };
      if (hits.length > 1) return { say: t.many(hits.slice(0, 3).map(nameOf)) };
      [exercise] = hits;
    }
    if (!exercise) return { say: t.noExercise };
    const session = lastSession(history, workout, exercise.id);
    if (!session) return { say: t.never(nameOf(exercise)) };
    const groups = [];
    for (const set of session.sets) {
      const desc = describe(set);
      if (groups.at(-1)?.desc === desc) groups.at(-1).n += 1;
      else groups.push({ desc, n: 1 });
    }
    const date = String(session.date) === String(workout.date) ? t.today
      : new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' })
        .format(new Date(`${String(session.date).slice(0, 10)}T00:00:00Z`));
    return { say: t.last(nameOf(exercise), date, groups.map(({ n, desc }) => t.group(n, desc)).join(t.then)) };
  };

  const startRounds = async ({ query, config }) => {
    let block;
    if (query) {
      const found = pick(query);
      block = found.block;
      if (!block && page.blocks().some((item) => findExercises([item.exercise], query).length)) return found;
      if (!block) {
        // Not in the workout yet: add it, like "sacco 3 round da 3 minuti" does.
        const hits = findExercises(await page.catalog(), query);
        if (hits.length !== 1) {
          return { say: hits.length ? t.many(hits.slice(0, 3).map(nameOf)) : t.unknownExercise(query) };
        }
        if (trackingOf(hits[0]).primary !== 'duration') return { say: t.roundsOnlyTime(nameOf(hits[0])) };
        block = await page.addExercise(hits[0]);
      }
    } else {
      const timed = (item) => item && trackingOf(item.exercise).primary === 'duration';
      block = timed(current()) ? current() : page.blocks().findLast(timed);
      if (!block) return { say: t.noTimed };
    }
    if (trackingOf(block.exercise).primary !== 'duration') return { say: t.roundsOnlyTime(nameOf(block.exercise)) };
    const full = page.roundConfig(block, {
      ...config,
      ...(config.rounds != null && { rounds: Math.min(MAX_ROUNDS, Math.max(1, config.rounds)) }),
      ...(config.work != null && { work: Math.min(3600, Math.max(5, config.work)) }),
    });
    page.startRounds(block, full);
    return { say: t.rounds(nameOf(block.exercise), full, time(full.work), time(full.pause)) };
  };

  const removeExercise = (block) => async () => {
    const undo = await page.removeExercise(block.workout_exercise_id);
    return { say: t.removed(nameOf(block.exercise)), undo, removed: block.exercise.name };
  };

  const startRest = (seconds) => {
    const length = seconds || page.rest().length || 90;
    page.rest().startFor(length);
    return { say: t.rest(time(length)) };
  };

  const handlers = {
    fix_set: async (action) => {
      const { block, row, number, say } = pickSet(action);
      if (say) return { say };
      if (!action.values) return { say: t.whichValue };
      const tracking = trackingOf(block.exercise);
      const { value, ...patch } = action.values;
      if (value != null) patch[FIELD[tracking.primary]] = value;
      const fields = { reps: 'reps', duration_seconds: 'duration', distance_meters: 'distance', weight_kg: 'weight_kg' };
      const allowed = Object.keys(patch).every((key) => showsField(tracking, fields[key]));
      const changed = { ...row, ...patch };
      if (!allowed || setRowError(changed, tracking) || !hasPrimaryValue(changed, tracking.primary)) {
        return { say: t.wrongValue };
      }
      const before = Object.fromEntries(Object.keys(patch).map((key) => [key, row[key]]));
      await page.changeSet(block.workout_exercise_id, row.set_id, patch);
      return {
        say: t.fixed(number, describe(changed)),
        undo: () => page.changeSet(block.workout_exercise_id, row.set_id, before),
      };
    },
    remove_set: async (action) => {
      const { block, row, number, say } = pickSet(action);
      if (say) return { say };
      const undo = await page.removeSet(block.workout_exercise_id, row.set_id);
      return { say: t.setRemoved(number, nameOf(block.exercise)), undo };
    },
    remove_exercise: async ({ query }) => {
      const { block, say } = pick(query);
      if (say) return { say };
      const sets = recordedOf(block).length;
      const run = removeExercise(block);
      return sets ? { say: t.askRemove(nameOf(block.exercise), sets), confirm: run } : run();
    },
    move_exercise: async ({ query, to }) => {
      const { block, say } = pick(query);
      if (say) return { say };
      const blocks = page.blocks();
      const from = blocks.indexOf(block);
      const target = { up: from - 1, down: from + 1, first: 0, last: blocks.length - 1 }[to];
      const index = Math.min(blocks.length - 1, Math.max(0, target));
      const id = block.workout_exercise_id;
      await page.moveExercise(id, index);
      return { say: t.moved(nameOf(block.exercise), index + 1), undo: () => page.moveExercise(id, from) };
    },

    rest_start: ({ seconds }) => startRest(seconds),
    rest_stop: () => {
      if (!page.rest().visible) return { say: t.noRest };
      page.rest().stop();
      return { say: t.restStopped };
    },
    rest_add: ({ seconds }) => {
      const rest = page.rest();
      if (!rest.visible) return { say: t.noRest };
      const total = Math.max(0, rest.left) + seconds;
      rest.startFor(total);
      return { say: t.rest(time(total)) };
    },

    rounds_start: startRounds,
    rounds_stop: () => {
      if (!page.rounds()) return null;
      page.stopRounds();
      return { say: t.roundsStopped };
    },
    pause: () => {
      const rounds = page.rounds();
      if (!rounds) return startRest(null);
      if (!rounds.paused) rounds.toggle();
      return { say: t.paused };
    },
    resume: () => {
      const rounds = page.rounds();
      if (!rounds?.paused) return null;
      rounds.toggle();
      return { say: t.resumed };
    },
    next: () => {
      const rounds = page.rounds();
      if (rounds && !rounds.over) {
        rounds.next();
        return { say: '' }; // the bell already tells
      }
      return page.rest().visible ? handlers.rest_stop() : null;
    },

    ask_left: (action, context) => {
      const rounds = page.rounds();
      if (rounds && !rounds.over) return { say: t.restLeft(time(rounds.left)) };
      const rest = page.rest();
      if (rest.visible && rest.left > 0) return { say: t.restLeft(time(rest.left)) };
      return handlers.ask_missing(action, context);
    },
    ask_missing: (_, { plan } = {}) => {
      const items = page.blocks()
        .filter((block) => !plan || block.exercise.name !== plan.name)
        .map((block) => [nameOf(block.exercise), plannedOf(block).length]);
      if (plan) items.unshift([exerciseNameLabel(plan.name, voiceLang(locale)), plan.total - plan.done]);
      const left = items.filter(([, n]) => n > 0);
      if (!left.length) return { say: t.nothingPlanned };
      return { say: `${t.leftIntro} ${left.map(([name, n]) => t.left(name, n)).join('. ')}.` };
    },
    ask_done: () => {
      const counts = page.blocks().map((block) => recordedOf(block).length).filter(Boolean);
      return { say: t.done(counts.reduce((a, b) => a + b, 0), counts.length) };
    },
    ask_last: lastTime,
    help: () => ({ say: t.help }),

    start_workout: () => ({ say: t.alreadyHere }),
    start_template: () => ({ say: t.alreadyHere }),
    continue_workout: () => (page.rounds()?.paused ? handlers.resume() : null),
    list_templates: () => null,
  };

  return {
    run: async (action, context) => handlers[action.type]?.(action, context) ?? null,

    /** Catalog name of the exercise being done, or null when nothing was done yet. */
    currentName: () => {
      const block = current();
      if (!block) return null;
      const started = block.workout_exercise_id === page.currentId() || recordedOf(block).length > 0;
      return started ? block.exercise.name : null;
    },

    /** "fine serie" without a spoken plan: log the next set of the scheda. */
    recordPlanned: async () => {
      const here = current();
      if (here && recordedOf(here).length && !plannedOf(here).length && !(here.planned_sets > 0)) return null;
      const next = nextPlanned();
      if (!next) return null;
      const { block, rows: [row, ...others] } = next;
      const number = recordedOf(block).length + 1;
      const total = number + others.length;
      const undo = await page.recordRow(block.workout_exercise_id, row.clientKey);
      let say = t.recorded(number, total, describe(row));
      if (!others.length) {
        const after = nextPlanned();
        say += ` ${after ? t.next(nameOf(after.block.exercise), after.rows.length, describe(after.rows[0])) : t.allDone}`;
      }
      return { say, undo };
    },

    /** Said before closing, like the warning on the screen. */
    uncheckedText: () => {
      const n = page.blocks().reduce((total, block) => total + plannedOf(block).length, 0);
      return n ? t.unchecked(n) : '';
    },

    /** Said when the rest ends: it also tells what comes next. */
    restOverText: (plan) => {
      if (plan) return t.restOver;
      const here = current();
      const next = nextPlanned();
      if (!next || next.block !== here) return t.restOver;
      const number = recordedOf(here).length + 1;
      return `${t.restOver} ${t.ready(nameOf(here.exercise), number, number + next.rows.length - 1, describe(next.rows[0]))}`;
    },

    roundsOverText: () => t.roundsOver,

    /** First words after a workout started from the Home by voice. */
    greeting: () => {
      const next = nextPlanned();
      return next ? t.next(nameOf(next.block.exercise), next.rows.length, describe(next.rows[0])).replace(/^(?:Prossimo|Next): /, '') : t.greeting;
    },

    createExercise: async (name, tracking) => {
      const exercise = await page.createExercise(name.charAt(0).toUpperCase() + name.slice(1), tracking);
      return t.created(exercise.name);
    },
  };
}
