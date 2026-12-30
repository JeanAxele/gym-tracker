// Hands-free voice mode: local (no LLM) command matching and the keyword
// filter that decides which transcripts are worth sending to the assistant.
// Pure functions, no browser APIs.

const PHRASES = {
  finish_set: [
    'fine serie',
    'serie finita',
    'serie fatta',
    'serie completata',
    'finito serie',
    'set done',
    'set finished',
    'done set',
    'end set',
    'finished set',
  ],
  finish_workout: [
    'fine allenamento',
    'allenamento finito',
    'allenamento terminato',
    'termina allenamento',
    'chiudi allenamento',
    'finish workout',
    'end workout',
    'workout done',
    'workout finished',
  ],
  undo: ['annulla', 'annullare', 'cancella', 'undo', 'cancel'],
  yes: ['si', 'conferma', 'confermo', 'va bene', 'yes', 'confirm'],
  no: ['no', 'nope'],
  stop_voice: [
    'stop voce',
    'basta voce',
    'disattiva voce',
    'esci modalita vocale',
    'stop listening',
    'stop voice',
  ],
};

// Fillers people put around short commands ("ok annulla", "allora fine serie").
const FILLERS = new Set(['ok', 'okay', 'allora', 'ehm', 'eh', 'dai', 'please', 'per', 'favore']);

const CHOICES = [
  ['1', 'uno', 'primo', 'prima', 'one', 'first'],
  ['2', 'due', 'secondo', 'seconda', 'two', 'second'],
  ['3', 'tre', 'terzo', 'terza', 'three', 'third'],
];

export function normalizeUtterance(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9.,\s]/g, ' ')
    .replace(/[.,](?!\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function coreWords(text) {
  return normalizeUtterance(text)
    .split(' ')
    .filter((word) => word && !FILLERS.has(word));
}

function containsPhrase(words, phrase) {
  const target = phrase.split(' ');
  for (let i = 0; i + target.length <= words.length; i += 1) {
    if (target.every((word, j) => words[i + j] === word)) return true;
  }
  return false;
}

// Short fixed commands. The whole utterance must be (almost) only the command,
// so "annulla" inside a longer sentence does not trigger an undo.
export function matchLocalCommand(text) {
  const words = coreWords(text);
  if (words.length === 0) return null;
  const joined = words.join(' ');

  for (const type of ['undo', 'yes', 'no']) {
    if (PHRASES[type].includes(joined)) return { type };
  }
  for (const type of ['finish_set', 'finish_workout', 'stop_voice']) {
    const hit = PHRASES[type].find((phrase) => containsPhrase(words, phrase));
    if (hit && words.length <= hit.split(' ').length + 1) return { type };
  }
  return null;
}

// "uno", "il primo", "2" → 0-based index (max 3 options are read aloud).
export function matchChoice(text, count) {
  const words = coreWords(text).filter((word) => !['il', 'la', 'lo', 'the', 'numero', 'number'].includes(word));
  if (words.length !== 1) return null;
  const index = CHOICES.findIndex((list) => list.includes(words[0]));
  if (index < 0 || index >= count) return null;
  return index;
}

const NUMBER_WORDS = new Set([
  'uno', 'una', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci',
  'undici', 'dodici', 'quindici', 'venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta',
  'settanta', 'ottanta', 'novanta', 'cento', 'mezzo',
  'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'fifteen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty',
  'seventy', 'eighty', 'ninety', 'hundred', 'half',
]);

// Compounds too: "sessantadue", "ventotto", "centottanta", "duecento", "sedici".
const ITALIAN_NUMBER =
  /^(?:(?:due|tre|quattro|cinque|sei|sette|otto|nove)?cento\w*|(?:vent|trent|quarant|cinquant|sessant|settant|ottant|novant)(?:[aio]|[aio]?(?:uno|due|tre|quattro|cinque|sei|sette|otto|nove))|(?:tre|quattor|se)dici|dicia(?:ssette|nnove)|diciotto)$/;

const KEYWORD_STEMS = [
  'serie', 'set', 'kg', 'chil', 'kil', 'ripetizion', 'rep', 'aggiung', 'add',
  'stess', 'same', 'altra', 'another', 'peso', 'weight', 'minut', 'second',
  'metri', 'meter', 'esercizi', 'exercis', 'allenament', 'workout', 'piu', 'more',
];

// Cheap gate before calling the LLM: a workout command almost always has a
// number or a gym keyword. Plain conversation nearby is dropped locally.
export function looksLikeWorkoutCommand(text, exerciseNames = []) {
  const normalized = normalizeUtterance(text);
  if (!normalized) return false;
  if (/\d/.test(normalized)) return true;
  const words = normalized.split(' ');
  if (words.some((word) => NUMBER_WORDS.has(word) || ITALIAN_NUMBER.test(word))) return true;
  if (words.some((word) => KEYWORD_STEMS.some((stem) => word.startsWith(stem)))) return true;
  return exerciseNames.some((name) => {
    const n = normalizeUtterance(name);
    return n && normalized.includes(n);
  });
}
