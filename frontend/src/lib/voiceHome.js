// Voice mode on the Home page: start a workout, a scheda, or go back to the open one.
// Same shape as createVoiceSession, so the hook and the panel work with both.

import { matchAction } from './voiceActions.js';
import { matchChoice, matchLocalCommand, normalizeUtterance } from './voiceCommands.js';
import { voiceLang } from './voiceSession.js';

const MAX_CHOICES = 3;

const TEXT = {
  it: {
    started: 'Ti ascolto. Di\' inizia allenamento, oppure inizia scheda e il nome.',
    resume: (name) => `Ti ascolto. ${name} è ancora aperto: di' continua, oppure nuovo allenamento.`,
    stillOpen: (name) => `${name} è ancora aperto. Di' continua, oppure nuovo allenamento.`,
    noneOpen: 'Non c\'è nessun allenamento aperto. Di\' inizia allenamento.',
    noTemplates: 'Non hai ancora nessuna scheda. Di\' inizia allenamento.',
    templates: (names) => `Le tue schede: ${names.join(', ')}.`,
    choose: (names) => `Quale? ${names.map((name, i) => `${i + 1}: ${name}`).join('. ')}.`,
    notFound: (q) => `Non trovo la scheda ${q}.`,
    openFirst: 'Prima apri un allenamento: di\' inizia allenamento.',
    help: 'Puoi dire: inizia allenamento, inizia scheda e il nome, continua, quali schede ho.',
    error: (message) => (message ? `Errore: ${message}` : 'Qualcosa è andato storto.'),
    dropped: 'Ok, lascio stare.',
    name: 'Allenamento',
  },
  en: {
    started: 'Listening. Say start workout, or start template and its name.',
    resume: (name) => `Listening. ${name} is still open: say continue, or new workout.`,
    stillOpen: (name) => `${name} is still open. Say continue, or new workout.`,
    noneOpen: 'There is no open workout. Say start workout.',
    noTemplates: 'You have no templates yet. Say start workout.',
    templates: (names) => `Your templates: ${names.join(', ')}.`,
    choose: (names) => `Which one? ${names.map((name, i) => `${i + 1}: ${name}`).join('. ')}.`,
    notFound: (q) => `I can't find the template ${q}.`,
    openFirst: 'Open a workout first: say start workout.',
    help: 'You can say: start workout, start template and its name, continue, which templates do I have.',
    error: (message) => (message ? `Error: ${message}` : 'Something went wrong.'),
    dropped: 'Ok, never mind.',
    name: 'Workout',
  },
};

export function matchTemplates(templates, query) {
  const wanted = normalizeUtterance(query).split(' ').filter(Boolean);
  const names = templates.map((template) => ({ template, label: normalizeUtterance(template.name) }));
  const exact = names.filter(({ label }) => label === wanted.join(' '));
  const hits = exact.length ? exact : names.filter(({ label }) =>
    wanted.every((word) => label.split(' ').some((part) => part.startsWith(word))));
  return hits.map(({ template }) => template);
}

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * `home`: { openWorkout(), templates(), startWorkout(name), startTemplate(id), open(id) }.
 * The last three leave the page, which also ends this session.
 */
export function createHomeSession({ locale = 'it-IT', home, speak = async () => {}, onChange, onStopRequested, onConnectionLost }) {
  const t = TEXT[voiceLang(locale)];
  const state = { busy: false, choices: null, lastHeard: '', lastSpoken: '', lastIgnored: '', disposed: false };
  let chain = Promise.resolve();

  const snapshot = () => ({
    busy: state.busy,
    plan: null,
    finishPending: false,
    choices: state.choices?.map((template) => template.name) ?? null,
    canUndo: false,
    lastHeard: state.lastHeard,
    lastSpoken: state.lastSpoken,
    lastIgnored: state.lastIgnored,
  });
  const emit = () => !state.disposed && onChange?.(snapshot());
  const say = async (text) => {
    if (!text || state.disposed) return;
    state.lastSpoken = text;
    emit();
    await Promise.resolve(speak(text)).catch(() => {});
  };

  const startTemplate = async (query) => {
    const templates = await home.templates();
    if (!templates.length) return say(t.noTemplates);
    const hits = query ? matchTemplates(templates, query) : templates;
    if (!hits.length) return say(t.notFound(query));
    if (hits.length === 1) return home.startTemplate(hits[0].id);
    state.choices = hits.slice(0, MAX_CHOICES);
    emit();
    return say(t.choose(state.choices.map((template) => template.name)));
  };

  const route = async (text) => {
    const local = matchLocalCommand(text);
    if (local?.type === 'stop_voice') return onStopRequested?.();
    if (state.choices) {
      const choices = state.choices;
      state.choices = null;
      const index = matchChoice(text, choices.length);
      const picked = index != null ? [choices[index]] : matchTemplates(choices, text);
      if (picked.length === 1) return home.startTemplate(picked[0].id);
      emit();
      if (local?.type === 'no' || local?.type === 'undo') return say(t.dropped);
    }
    const action = matchAction(text);
    const open = home.openWorkout();
    switch (action?.type) {
      case 'start_workout':
        if (open && !action.force) return say(t.stillOpen(open.name));
        return home.startWorkout(capital(action.name) || t.name);
      case 'start_template':
        return startTemplate(action.query);
      case 'continue_workout':
      case 'resume':
        return open ? home.open(open.id) : say(t.noneOpen);
      case 'list_templates': {
        const names = (await home.templates()).map((template) => template.name);
        return say(names.length ? t.templates(names) : t.noTemplates);
      }
      case 'help':
        return say(t.help);
      case undefined:
        state.lastIgnored = text;
        return emit();
      default:
        return say(t.openFirst);
    }
  };

  const serial = (fn) => {
    const run = chain.then(fn, fn);
    chain = run.catch(() => {});
    return run;
  };

  return {
    greeting: () => {
      const open = home.openWorkout();
      return open ? t.resume(open.name) : t.started;
    },
    handleTranscript(text) {
      const trimmed = String(text || '').trim();
      if (!trimmed) return Promise.resolve();
      return serial(async () => {
        if (state.disposed) return;
        Object.assign(state, { busy: true, lastHeard: trimmed, lastIgnored: '' });
        emit();
        try {
          await route(trimmed);
        } catch (error) {
          if (error?.status == null && /network|timeout|offline/i.test(error?.message || '')) onConnectionLost?.();
          else await say(t.error(error?.message));
        } finally {
          state.busy = false;
          emit();
        }
      });
    },
    announce: (text) => serial(() => say(text)),
    snapshot,
    dispose() {
      state.disposed = true;
    },
  };
}
