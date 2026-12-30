import { describe, expect, it } from 'vitest';

import { matchAction, matchTracking, normalizeAction } from './voiceActions.js';
import { matchLocalCommand } from './voiceCommands.js';

const table = (rows) => rows.forEach(([text, expected]) => {
  expect(matchAction(text), text).toEqual(expected);
});

describe('voice actions', () => {
  it('reads numbers and times', () => {
    expect(normalizeAction('un minuto e mezzo')).toBe('90 sec');
    expect(normalizeAction('due minuti e trenta')).toBe('150 sec');
    expect(normalizeAction('sixty five kilos')).toBe('65 kg');
    expect(normalizeAction('ventotto ripetizioni')).toBe('28 reps');
    expect(normalizeAction('62,5 chili')).toBe('62.5 kg');
    expect(normalizeAction('sessanta chili e mezzo')).toBe('60.5');
    expect(normalizeAction('centotto chili')).toBe('108 kg');
    expect(normalizeAction('centottanta chili')).toBe('180 kg');
    expect(normalizeAction('duecentoventi chili')).toBe('220 kg');
  });

  it('starts workouts and templates', () => table([
    ['inizia allenamento', { type: 'start_workout', name: '', force: false }],
    ['Inizia un nuovo allenamento', { type: 'start_workout', name: '', force: true }],
    ['inizia allenamento gambe pesanti', { type: 'start_workout', name: 'gambe pesanti', force: false }],
    ['start workout', { type: 'start_workout', name: '', force: false }],
    ['start a new workout called leg day', { type: 'start_workout', name: 'leg day', force: true }],
    ['inizia la scheda petto', { type: 'start_template', query: 'petto' }],
    ['avvia scheda', { type: 'start_template', query: '' }],
    ['start the push day template', { type: 'start_template', query: 'push day' }],
    ['continua allenamento', { type: 'continue_workout' }],
    ["riprendi l'allenamento", { type: 'continue_workout' }],
    ['quali schede ho', { type: 'list_templates' }],
  ]));

  it('corrects a set', () => table([
    ['la seconda serie erano 8', { type: 'fix_set', set: 1, values: { value: 8 }, query: '' }],
    ['erano 8', { type: 'fix_set', set: 'last', values: { value: 8 }, query: '' }],
    ['erano otto ripetizioni a sessantadue e mezzo', { type: 'fix_set', set: 'last', values: { reps: 8, weight_kg: 62.5 }, query: '' }],
    ["correggi l'ultima serie 8 a 60", { type: 'fix_set', set: 'last', values: { reps: 8, weight_kg: 60 }, query: '' }],
    ['correggi serie 2 a 65 chili', { type: 'fix_set', set: 1, values: { weight_kg: 65 }, query: '' }],
    ['cambia il peso a 70', { type: 'fix_set', set: 'last', values: { weight_kg: 70 }, query: '' }],
    ['la prima serie di panca erano 12', { type: 'fix_set', set: 0, values: { value: 12 }, query: 'panca' }],
    ["correggi l'ultima serie", { type: 'fix_set', set: 'last', values: null, query: '' }],
    ['the second set was 8 reps', { type: 'fix_set', set: 1, values: { reps: 8 }, query: '' }],
    ['change the last set to 8 at 60', { type: 'fix_set', set: 'last', values: { reps: 8, weight_kg: 60 }, query: '' }],
    ['erano 45 secondi', { type: 'fix_set', set: 'last', values: { duration_seconds: 45 }, query: '' }],
    ['ieri era il 3 dicembre', null],
    ['era ora', null],
  ]));

  it('removes and moves', () => table([
    ["togli l'ultima serie", { type: 'remove_set', set: 'last', query: '' }],
    ['cancella la terza serie di squat', { type: 'remove_set', set: 2, query: 'squat' }],
    ['remove set 2', { type: 'remove_set', set: 1, query: '' }],
    ['togli la panca piana', { type: 'remove_exercise', query: 'panca piana' }],
    ['sposta lo squat per primo', { type: 'move_exercise', to: 'first', query: 'squat' }],
    ['sposta squat giù', { type: 'move_exercise', to: 'down', query: 'squat' }],
    ['move bench press up', { type: 'move_exercise', to: 'up', query: 'bench press' }],
  ]));

  it('drives the timers', () => table([
    ['recupero 2 minuti', { type: 'rest_start', seconds: 120 }],
    ['novanta secondi di recupero', { type: 'rest_start', seconds: 90 }],
    ['avvia il recupero', { type: 'rest_start', seconds: null }],
    ['start rest', { type: 'rest_start', seconds: null }],
    ['altri 30 secondi', { type: 'rest_add', seconds: 30 }],
    ['ferma il recupero', { type: 'rest_stop' }],
    ['skip the rest', { type: 'rest_stop' }],
    ['quanto manca', { type: 'ask_left' }],
    ['avvia 5 round da 3 minuti con 1 minuto di pausa al sacco', { type: 'rounds_start', config: { rounds: 5, work: 180, pause: 60 }, query: 'sacco' }],
    ['inizia i round', { type: 'rounds_start', config: {}, query: '' }],
    ['start 3 rounds of 2 minutes', { type: 'rounds_start', config: { rounds: 3, work: 120 }, query: '' }],
    ['avvia 4 riprese da 30 secondi senza pausa', { type: 'rounds_start', config: { rounds: 4, work: 30, pause: 0 }, query: '' }],
    ['pausa', { type: 'pause' }],
    ['riprendi', { type: 'resume' }],
    ['prossimo round', { type: 'next' }],
    ['ferma i round', { type: 'rounds_stop' }],
  ]));

  it('understands questions', () => table([
    ["quanto ho fatto l'ultima volta?", { type: 'ask_last', query: '' }],
    ["cosa ho fatto l'ultima volta di panca piana", { type: 'ask_last', query: 'panca piana' }],
    ['what did I do last time on back squat', { type: 'ask_last', query: 'back squat' }],
    ['cosa manca?', { type: 'ask_missing' }],
    ['prossimo esercizio', { type: 'ask_missing' }],
    ["what's next", { type: 'ask_missing' }],
    ['quante serie ho fatto', { type: 'ask_done' }],
    ['cosa posso dire', { type: 'help' }],
  ]));

  it('leaves the existing commands and chatter alone', () => {
    for (const text of [
      'panca piana 3 serie da 10 a 60 kg', 'sacco 3 round da 3 minuti', 'aggiungi stacco da terra', 'altra serie',
      '5 chili in più', '8 con lo stesso peso', 'plank 60 secondi', 'squat 10 a 100', 'ho fatto 10 ripetizioni di panca a 60 chili',
      'ciao come stai oggi', 'ci vediamo dopo', 'bench press 3 sets of 10 at 60', 'another set', 'corsa 5 chilometri',
      'ti ho detto che era bello', 'metti la musica', 'dopo andiamo a mangiare', 'fai piano',
    ]) expect(matchAction(text), text).toBeNull();
    for (const text of ['fine serie', 'annulla', 'fine allenamento', 'stop voce']) {
      expect(matchLocalCommand(text), text).not.toBeNull();
      expect(matchAction(text), text).toBeNull();
    }
  });

  it('reads how a new exercise is measured', () => {
    expect(matchTracking('ripetizioni')).toBe('reps');
    expect(matchTracking('a tempo')).toBe('duration');
    expect(matchTracking('distance')).toBe('distance');
    expect(matchTracking('boh')).toBeNull();
  });
});
