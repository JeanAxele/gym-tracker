// Examples shown in the voice panel, in the language the microphone listens to.

import { voiceLang } from './voiceSession.js';

const WORKOUT = {
  it: ['panca piana 3 serie da 10 a 60 kg', 'fine serie', 'erano 8 a 60', "togli l'ultima serie", 'togli la panca piana',
    'recupero 2 minuti', 'ferma il recupero', 'avvia 3 round da 3 minuti al sacco', "quanto ho fatto l'ultima volta",
    'cosa manca', 'annulla', 'fine allenamento', 'stop voce'],
  en: ['bench press 3 sets of 10 at 60 kg', 'set done', 'it was 8 at 60', 'remove the last set', 'remove bench press',
    'rest 2 minutes', 'stop the rest', 'start 3 rounds of 3 minutes on heavy bag', 'what did I do last time',
    "what's left", 'undo', 'finish workout', 'stop voice'],
};
const HOME = {
  it: ['inizia allenamento', 'inizia allenamento gambe', 'inizia scheda petto', 'quali schede ho', 'continua', 'stop voce'],
  en: ['start workout', 'start workout legs', 'start template chest', 'which templates do I have', 'continue', 'stop voice'],
};

export const voiceHelp = (locale, home = false) => (home ? HOME : WORKOUT)[voiceLang(locale)];
