// The API answers in English. With the app in Italian, known messages are translated; an unknown one is
// kept, because a technical detail is still more useful than nothing.

import { language } from './i18n.js';

const EXACT = {
  'Invalid email or password': 'Email o password non corretti.',
  'Email already registered': 'Questa email è già registrata.',
  'Invalid or expired token': 'Accesso scaduto. Accedi di nuovo.',
  'Not authenticated': 'Accedi per continuare.',
  'User no longer exists': 'L’account non esiste più.',
  'Workout not found': 'Allenamento non trovato.',
  'Workout exercise not found': 'Esercizio non trovato nell’allenamento.',
  'Set not found': 'Serie non trovata.',
  'Exercise not found': 'Esercizio non trovato.',
  'Template not found': 'Scheda non trovata.',
  'Workout changed on the server': 'Allenamento modificato da un altro dispositivo.',
  'Workout was deleted or is unavailable': 'Allenamento eliminato o non disponibile.',
  'No eligible exercises to save as a template': 'Registra almeno una serie per creare la scheda.',
  'Name must contain at least one character': 'Il nome è obbligatorio.',
  'Global templates cannot be modified': 'Le schede predefinite non si modificano.',
  'Only global templates can be personalized': 'Si personalizzano solo le schede predefinite.',
  'Global exercises cannot be modified': 'Gli esercizi predefiniti non si modificano.',
  'Tracking cannot be changed once the exercise has recorded sets':
    'La misura non si cambia dopo aver registrato delle serie.',
  'Voice assistant is not configured': 'L’assistente vocale non è configurato.',
  'Assistant is unavailable': 'L’assistente non è disponibile.',
  'Assistant timed out': 'L’assistente non ha risposto in tempo.',
  'Assistant is busy, try again shortly': 'L’assistente è occupato. Riprova tra poco.',
  'Too many assistant requests. Try again in a minute.': 'Troppe richieste. Riprova tra un minuto.',
  'Assistant returned an invalid interpretation': 'Non ho capito il comando.',
  'Assistant returned an empty interpretation': 'Non ho capito il comando.',
  'I could not understand that command': 'Non ho capito il comando.',
  'Command not recognized': 'Comando non riconosciuto.',
  'Please choose an option': 'Scegli un’opzione.',
  'Which exercise should I update?': 'Quale esercizio devo aggiornare?',
  'No recorded set to copy from': 'Nessuna serie da copiare.',
  'Weight cannot be negative': 'Il peso non può essere negativo.',
  'No active session': 'Nessun allenamento in corso.',
  'Multiple active sessions': 'Ci sono più allenamenti in corso.',
  'Multiple exercises match this query': 'Più esercizi corrispondono.',
  'Multiple templates match this query': 'Più schede corrispondono.',
  'Multiple workout exercises match': 'Più esercizi dell’allenamento corrispondono.',
  'No matching workout exercise': 'L’esercizio non è in questo allenamento.',
  'Internal server error': 'Errore del server. Riprova.',
  'Validation error': 'Dati non validi.',
  'Text contains invalid characters': 'Il testo contiene caratteri non validi.',
  'Resource not found': 'Non trovato.',
  'Network Error': 'Server non raggiungibile.',
  'Log set': 'Registra serie',
};

const PATTERNS = [
  [/^email: value is not a valid email address.*$/, 'Inserisci un’email valida'],
  [/^An exercise named '(.+)' already exists in .+$/, 'Esiste già un esercizio “$1”.'],
  [/^A template named '(.+)' already exists.*$/, 'Esiste già una scheda “$1”.'],
  [/^Create workout: (.+)$/, 'Crea allenamento: $1'],
  [/^Add exercise: (.+)$/, 'Aggiungi esercizio: $1'],
  [/^Log set: (.+)$/, 'Registra serie: $1'],
  [/^Finish workout: (.+)$/, 'Chiudi allenamento: $1'],
  [/^Start template: (.+)$/, 'Avvia scheda: $1'],
  [/^At most (\d+) commands are allowed$/, 'Al massimo $1 comandi per volta.'],
  [/^timeout of \d+ms exceeded$/, 'Il server non risponde.'],
  [/^Request failed with status code (\d+)$/, 'Errore del server ($1).'],
];

export function serverMessage(message, lang = language()) {
  if (!message || lang !== 'it') return message;
  if (Object.hasOwn(EXACT, message)) return EXACT[message];
  for (const [pattern, text] of PATTERNS) {
    if (pattern.test(message)) return message.replace(pattern, text);
  }
  return message;
}
