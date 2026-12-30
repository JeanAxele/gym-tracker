// Voice commands understood on the phone, without asking the server: start a workout,
// correct or remove something, drive the timers, ask a question.
// Pure text → action. Italian and English together: nobody mixes them by accident.
//
// Each rule must fit (almost) the whole sentence, so gym chatter does not trigger it.

import { normalizeUtterance } from './voiceCommands.js';

const IT_UNITS = ['zero', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci',
  'undici', 'dodici', 'tredici', 'quattordici', 'quindici', 'sedici', 'diciassette', 'diciotto', 'diciannove'];
const IT_TENS = ['venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta'];
const EN_UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

const NUMBERS = new Map([['un', 1], ['una', 1], ['cento', 100], ['hundred', 100]]);
for (const list of [IT_UNITS, EN_UNITS]) list.forEach((word, value) => NUMBERS.set(word, value));
EN_TENS.forEach((word, i) => NUMBERS.set(word, (i + 2) * 10));
IT_TENS.forEach((word, i) => {
  NUMBERS.set(word, (i + 2) * 10);
  for (let unit = 1; unit < 10; unit += 1) {
    const stem = unit === 1 || unit === 8 ? word.slice(0, -1) : word; // ventuno, ventotto
    NUMBERS.set(stem + IT_UNITS[unit], (i + 2) * 10 + unit);
  }
});
const BELOW_HUNDRED = [...NUMBERS].filter(([, value]) => value > 0 && value < 100);
['', '', ...IT_UNITS.slice(2, 10)].forEach((prefix, hundreds) => {
  if (!hundreds) return; // cento, duecento … novecento
  NUMBERS.set(`${prefix}cento`, hundreds * 100);
  for (const [word, value] of BELOW_HUNDRED) {
    NUMBERS.set(`${prefix}cento${word}`, hundreds * 100 + value);
    if (/^ott(?:o|a)/.test(word)) NUMBERS.set(`${prefix}cent${word}`, hundreds * 100 + value); // centotto, centottanta
  }
});

const ORDINALS = [
  ['prima', 'primo', 'first'], ['seconda', 'second'], ['terza', 'terzo', 'third'], ['quarta', 'quarto', 'fourth'],
  ['quinta', 'quinto', 'fifth'], ['sesta', 'sesto', 'sixth'], ['settima', 'settimo', 'seventh'],
  ['ottava', 'ottavo', 'eighth'], ['nona', 'nono', 'ninth'], ['decima', 'decimo', 'tenth'],
];
const ordinal = (word) => ORDINALS.findIndex((list) => list.includes(word));

const FILLERS = /^(?:ok|okay|allora|ehm|eh|dai|senti|please|hey)\s+|\s+(?:per favore|please|grazie|thanks)$/g;

/** Numbers as digits, units as fixed words: "un minuto e mezzo" → "90 sec". */
export function normalizeAction(text) {
  const words = normalizeUtterance(text).split(' ');
  const out = [];
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const tens = EN_TENS.indexOf(word);
    const unit = tens >= 0 ? EN_UNITS.indexOf(words[i + 1]) : -1;
    const number = NUMBERS.get(word);
    if (unit > 0 && unit < 10) {
      out.push(String((tens + 2) * 10 + unit)); // "sixty five"
      i += 1;
    } else if (number == null) {
      out.push(word);
    } else if (['un', 'una'].includes(word) && !/^(minut|second)/.test(words[i + 1] || '')) {
      out.push(word); // an article, not a number
    } else {
      out.push(String(number));
    }
  }
  return out.join(' ')
    .replace(/(\d)(kg|min|sec|s)\b/g, '$1 $2')
    .replace(/\b(?:minuti|minuto|minutes|minute|min)\b/g, 'min')
    .replace(/\b(?:secondi|secondo|seconds|sec)\b/g, 'sec')
    .replace(/(\d) second\b/g, '$1 sec')
    .replace(/\b(?:chili|chilo|kili|kilo|kilos|chilogrammi|kgs)\b/g, 'kg')
    .replace(/\b(?:ripetizioni|ripetizione|rip|repetitions|reps?|volte)\b/g, 'reps')
    .replace(/\b(?:riprese|ripresa|rounds)\b/g, 'round')
    .replace(/\b(?:mezzo min|mezz min|half a min|half min)\b/g, '30 sec')
    .replace(/\b(\d+) (?:min e mezzo|and a half min|min and a half)\b/g, (_, m) => `${m * 60 + 30} sec`)
    .replace(/\b(\d+) (?:kg )?(?:e mezzo|and a half)\b/g, '$1.5')
    .replace(/\b(\d+) min(?: e| and)? (\d+)(?: sec)?\b/g, (_, m, s) => `${m * 60 + Number(s)} sec`)
    .replace(/\b(\d+) min\b/g, (_, m) => `${m * 60} sec`)
    .replace(/\b(?:chilometri|chilometro|kilometers|kilometer)\b/g, 'km')
    .replace(/\b(?:metri|metro|meters|meter)\b/g, 'meters')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(FILLERS, '')
    .trim();
}

const STOP = new Set(['il', 'lo', 'la', 'i', 'gli', 'le', 'l', 'un', 'una', 'di', 'del', 'della', 'dello', 'dei', 'degli',
  'delle', 'dell', 'da', 'a', 'al', 'allo', 'alla', 'all', 'ai', 'in', 'su', 'sul', 'sulla', 'per', 'con', 'e', 'che',
  'the', 'an', 'of', 'on', 'for', 'to', 'with', 'my', 'and', 'esercizio', 'exercise', 'come', 'as', 'mio', 'mia']);
/** The exercise named in what is left of a sentence, or ''. */
export const nameIn = (rest) => rest.split(' ').filter((word) => word && !STOP.has(word)).join(' ');

const REST = '(?:recupero|riposo|timer(?: di recupero)?|rest(?: timer)?)';
const START = '(?:avvia|inizia|comincia|parti con|fai partire|fai|start|begin)';
const REMOVE = '(?:togli|elimina|cancella|rimuovi|leva|delete|remove)';
const ART = '(?: il| lo| la| l| i| gli| le| un| una| the| a| an| my)?';
const rx = (source) => new RegExp(`^(?:${source})$`);

const FIXED = [
  [rx(`(?:ferma|salta|basta|stop|annulla|skip|togli|cancella|chiudi)${ART} ${REST}|${REST} finito`), { type: 'rest_stop' }],
  [rx('(?:metti )?(?:in )?pausa|pause'), { type: 'pause' }],
  [rx('riprendi|continua|resume|continue|riparti'), { type: 'resume' }],
  [rx('(?:vai al )?prossimo round|(?:next|skip)(?: the)?(?: round)?|salta(?: il round)?|round finito|round done|avanti'), { type: 'next' }],
  [rx(`(?:ferma|interrompi|basta|stop|chiudi|end)${ART} (?:round|timer (?:a )?round|round timer)|interrompi`), { type: 'rounds_stop' }],
  [rx('(?:quanto(?: tempo| recupero)? (?:manca|resta)|quanto recupero|how (?:long|much)(?: time| rest)?(?: is)? left|time left)'), { type: 'ask_left' }],
  [rx('(?:che )?(?:cosa|quanto|quante serie|quali esercizi|what|how many sets|which exercises)(?: mi)?(?: ancora)? (?:manca|mancano|resta|restano|is left|s left|are left|left)(?: ancora| da fare| to do)?|a che punto sono|where am i|(?:qual e il )?prossimo esercizio|(?:what s (?:the )?)?next exercise|what s next|(?:che )?cosa (?:devo fare|faccio|c e)(?: adesso| ora| dopo)?'), { type: 'ask_missing' }],
  [rx('(?:quante serie|quanto|che cosa|cosa) ho fatto(?: finora| oggi| fino a adesso)?|(?:how many sets|what)(?: have)? (?:i done|did i do)(?: so far| today)?'), { type: 'ask_done' }],
  [rx('aiuto|help|(?:che )?cosa posso (?:dire|dirti)|che comandi (?:ci sono|conosci)|what can i say'), { type: 'help' }],
  [rx('(?:continua|riprendi|riapri|torna a|continue|resume|reopen)(?: l| the| my)? ?(?:allenamento|workout)'), { type: 'continue_workout' }],
  [rx('(?:quali|che|elenca|leggi|dimmi|what|which|list|read)(?: le| mie| the| my| sono)* (?:schede|scheda|templates|template|routines)(?: ho| ci sono| do i have| mie)?'), { type: 'list_templates' }],
];

const DURATION = '(\\d+) sec';
const REST_FOR = [
  rx(`(?:${START}${ART} )?${REST}(?: di| da| for| of)? ${DURATION}`),
  rx(`(?:${START} )?${DURATION}(?: di| of)? ${REST}`),
];
const REST_START = rx(`${START}${ART} ${REST}`);
const REST_ADD = rx(`(?:aggiungi|altri|ancora|piu|dammi altri|add|another|give me another) ${DURATION}(?: (?:di|al|of|to the|to) ${REST})?`);
const NEW_WORKOUT = /^(?:inizia|iniziamo|comincia|cominciamo|avvia|crea|nuovo|start|begin|new|create)(?: un| l| il| a| the| new| nuovo)* (?:allenamento|workout)(?: vuoto)?(?: (?:di|da|per|chiamato|called|for))? ?(.*)$/;
const NEW_WORKOUT_FORCED = /\b(?:nuovo|new)\b/;
const TEMPLATE = /^(?:inizia|iniziamo|comincia|avvia|apri|fai|facciamo|usa|start|begin|use|open)(?: la| una| the| my| a)* (?:scheda|template|routine|programma)(?: (?:di|da|per))? ?(.*)$/;
const TEMPLATE_EN = /^(?:start|begin|use|open)(?: the| my)? (.+) (?:template|routine)$/;
const MOVE = [
  [/^(?:sposta|metti|move|put) (.+?)(?: in| al| per)? (?:su|sopra|prima|up|earlier)$/, 'up'],
  [/^(?:sposta|metti|move|put) (.+?)(?: in)? (?:giu|sotto|dopo|down|later)$/, 'down'],
  [/^(?:sposta|metti|move|put) (.+?)(?: per| al| come| as)? (?:primo|inizio|first|to the top)$/, 'first'],
  [/^(?:sposta|metti|move|put) (.+?)(?: per| alla| come| as)? (?:ultimo|ultima|fine|last|to the end)$/, 'last'],
];

const LAST_SET = /\b(?:l )?(?:ultima|last)(?: serie| set)?\b/;
const SET_NUMBER = /\b(?:serie|set)(?: numero| number)? (\d+)\b/;

/** Takes "la seconda serie", "set 2", "l'ultima serie" out of a sentence. */
function takeSet(s) {
  const word = s.split(' ').find((item, i, all) => ordinal(item) >= 0 && /^(?:serie|set)$/.test(all[i + 1] || ''));
  if (word) return { set: ordinal(word), rest: s.replace(new RegExp(`\\b${word} (?:serie|set)\\b`), ' ') };
  if (LAST_SET.test(s)) return { set: 'last', rest: s.replace(LAST_SET, ' ') };
  const number = SET_NUMBER.exec(s);
  if (number) return { set: Number(number[1]) - 1, rest: s.replace(SET_NUMBER, ' ') };
  return { set: null, rest: s };
}

/** Values said in a correction, taken out of the sentence. A bare number has no unit yet. */
function takeValues(s) {
  let rest = ` ${s} `;
  const values = {};
  const take = (regex, use) => {
    const match = regex.exec(rest);
    if (!match) return;
    use(match);
    rest = rest.replace(regex, ' ');
  };
  take(/ (\d+)(?: reps)? (?:a|at|con|with|da|per|x) (\d+(?:\.\d+)?)(?: kg)? /, (m) => {
    values.reps = Number(m[1]);
    values.weight_kg = Number(m[2]);
  });
  take(/ (\d+(?:\.\d+)?) kg /, (m) => { values.weight_kg = Number(m[1]); });
  take(/ (\d+) reps /, (m) => { values.reps = Number(m[1]); });
  take(/ (\d+) sec /, (m) => { values.duration_seconds = Number(m[1]); });
  take(/ (\d+(?:\.\d+)?) km /, (m) => { values.distance_meters = Math.round(Number(m[1]) * 1000); });
  take(/ (\d+) meters /, (m) => { values.distance_meters = Number(m[1]); });
  if (/ (?:peso|weight) /.test(rest)) {
    take(/ (\d+(?:\.\d+)?) /, (m) => { values.weight_kg = Number(m[1]); });
    rest = rest.replace(/ (?:peso|weight) /, ' ');
  }
  take(/ (\d+) /, (m) => { values.value = Number(m[1]); });
  return { values, rest: rest.replace(/\s+/g, ' ').trim() };
}

const FIX = /^(?:correggi|correzione|modifica|cambia|ho sbagliato|sbagliato|fix|correct|change|update|wrong)\b/;
const WAS = /\b(?:era|erano|sono|was|were|make it|it was|in realta|actually)\b/g;

function matchFix(s) {
  const asked = FIX.test(s);
  const was = /\b(?:era|erano|was|were|make it)\b/.test(s);
  if (!asked && !was) return null;
  const { set, rest } = takeSet(s);
  const { values, rest: words } = takeValues(rest.replace(FIX, ' ').replace(WAS, ' '));
  const query = nameIn(words.replace(/\b(?:no|it|le|it s|reps|kg|serie|set)\b/g, ' ').replace(/\s+/g, ' '));
  const said = Object.keys(values).length > 0;
  // "ieri era il 3 dicembre": without "correggi" or a set, only bare values count.
  if (!asked && (!said || (set == null && query))) return null;
  if (asked && !said && set == null && query) return null;
  return { type: 'fix_set', set: set ?? 'last', values: said ? values : null, query };
}

function matchRemove(s) {
  const verb = new RegExp(`^${REMOVE}\\b`);
  if (!verb.test(s)) return null;
  const { set, rest } = takeSet(s);
  const query = nameIn(rest.replace(verb, ' ').replace(/\s+/g, ' ').trim());
  if (set != null) return { type: 'remove_set', set, query };
  if (!query || /\d/.test(query) || /\b(?:serie|set|allenamento|workout)\b/.test(query)) return null;
  return { type: 'remove_exercise', query };
}

function matchRounds(s) {
  if (!new RegExp(`^${START}\\b`).test(s) || !/\bround\b/.test(s)) return null;
  let rest = s.replace(new RegExp(`^${START}\\b`), ' ');
  const config = {};
  rest = rest.replace(/ (\d+) round\b/, (_, n) => { config.rounds = Number(n); return ' '; });
  const PAUSE_WORD = '(?:pausa|recupero|riposo|rest|pause)';
  rest = rest.replace(new RegExp(` (\\d+) sec (?:(?:di|of) )?${PAUSE_WORD}\\b`), (_, n) => { config.pause = Number(n); return ' '; });
  if (config.pause == null) {
    rest = rest.replace(new RegExp(` ${PAUSE_WORD}(?: di| da| of)? (\\d+) sec\\b`), (_, n) => { config.pause = Number(n); return ' '; });
  }
  if (new RegExp(` (?:senza|no|without) ${PAUSE_WORD}\\b`).test(rest)) {
    config.pause = 0;
    rest = rest.replace(new RegExp(` (?:senza|no|without) ${PAUSE_WORD}\\b`), ' ');
  }
  rest = rest.replace(/ (\d+) sec\b/, (_, n) => { config.work = Number(n); return ' '; });
  if (/\d/.test(rest)) return null;
  const query = nameIn(rest.replace(/\b(?:timer|round|pausa|minute|min)\b/g, ' ').replace(/\s+/g, ' ').trim());
  return { type: 'rounds_start', config, query };
}

function matchLastTime(s) {
  if (!/\b(?:ultima volta|volta scorsa|last time|last session)\b/.test(s)) return null;
  const query = nameIn(s
    .replace(/\b(?:ultima volta|volta scorsa|last time|last session)\b/g, ' ')
    .replace(/\b(?:quanto|quanti|quante|cosa|che|ho|avevo|fatto|faccio|kg|reps|serie|peso|sollevato|usato|dimmi|what|how|much|many|did|do|i|was|weight|lift|lifted|tell|me|sets)\b/g, ' ')
    .replace(/\s+/g, ' ').trim());
  return { type: 'ask_last', query };
}

/** The local action said in `text`, or null: the caller goes on with the other commands. */
export function matchAction(text) {
  const s = normalizeAction(text);
  if (!s) return null;

  for (const [regex, action] of FIXED) if (regex.test(s)) return { ...action };

  const last = matchLastTime(s);
  if (last) return last;

  for (const regex of REST_FOR) {
    const match = regex.exec(s);
    if (match) return { type: 'rest_start', seconds: Number(match[1]) };
  }
  if (REST_START.test(s)) return { type: 'rest_start', seconds: null };
  const more = REST_ADD.exec(s);
  if (more) return { type: 'rest_add', seconds: Number(more[1]) };

  const rounds = matchRounds(s);
  if (rounds) return rounds;

  const template = TEMPLATE.exec(s) || TEMPLATE_EN.exec(s);
  if (template) return { type: 'start_template', query: nameIn(template[1]) };
  const workout = NEW_WORKOUT.exec(s);
  if (workout) {
    return { type: 'start_workout', name: workout[1].trim(), force: NEW_WORKOUT_FORCED.test(s) };
  }

  for (const [regex, to] of MOVE) {
    const match = regex.exec(s);
    if (match && nameIn(match[1])) return { type: 'move_exercise', to, query: nameIn(match[1]) };
  }
  return matchRemove(s) || matchFix(s);
}

/** Answer to "create this exercise?": how it is measured, or null. */
export function matchTracking(text) {
  const s = ` ${normalizeAction(text)} `;
  if (/ (?:reps|peso|pesi|weight|weights) /.test(s)) return 'reps';
  if (/ (?:tempo|time|durata|sec|minuti) /.test(s)) return 'duration';
  if (/ (?:distanza|distance|meters|km) /.test(s)) return 'distance';
  return null;
}
