// Italian names for the predefined catalog, used when the app is in Italian. Display only: the database, the API and the
// voice rules keep the original names. Personal exercises are shown as the user wrote them.

import { language } from './i18n.js';

const NAMES = {
  'Bench Press': 'Panca piana',
  'Incline Dumbbell Press': 'Panca inclinata con manubri',
  'Push Up': 'Piegamenti',
  Deadlift: 'Stacco da terra',
  'Pull Up': 'Trazioni',
  'Barbell Row': 'Rematore con bilanciere',
  'Lat Pulldown': 'Lat machine',
  'Back Squat': 'Squat',
  'Front Squat': 'Squat frontale',
  'Leg Press': 'Pressa',
  'Romanian Deadlift': 'Stacco rumeno',
  'Leg Curl': 'Leg curl',
  'Calf Raise': 'Polpacci (calf)',
  'Overhead Press': 'Lento avanti',
  'Lateral Raise': 'Alzate laterali',
  'Face Pull': 'Face pull',
  'Barbell Curl': 'Curl con bilanciere',
  'Dumbbell Curl': 'Curl con manubri',
  'Triceps Pushdown': 'Pushdown tricipiti',
  Skullcrusher: 'French press',
  'Hanging Leg Raise': 'Sollevamento gambe alla sbarra',
  'Cable Crunch': 'Crunch ai cavi',
  'Heavy Bag': 'Sacco',
  'Shadow Boxing': 'Boxe a vuoto',
  'Pad Work': 'Colpitori',
  'Jump Rope': 'Salto con la corda',
  'Hamstring Stretch': 'Allungamento femorali',
  'Quad Stretch': 'Allungamento quadricipiti',
  'Hip Flexor Stretch': 'Allungamento flessori dell’anca',
  'Glute Stretch': 'Allungamento glutei',
  'Calf Stretch': 'Allungamento polpacci',
  'Chest Stretch': 'Allungamento petto',
  'Shoulder Stretch': 'Allungamento spalle',
  'Back Stretch': 'Allungamento schiena',
};

const GROUPS = {
  Chest: 'Petto', Back: 'Schiena', Legs: 'Gambe', Shoulders: 'Spalle', Arms: 'Braccia',
  Core: 'Addome', Boxing: 'Boxe', Stretching: 'Stretching',
};

export const exerciseNameLabel = (name, lang = language()) =>
  (lang === 'it' && Object.hasOwn(NAMES, name) ? NAMES[name] : name);
export const muscleGroupLabel = (group) =>
  (language() === 'it' && Object.hasOwn(GROUPS, group) ? GROUPS[group] : group);

/** Italian name, original name, synonyms and muscle group all match. */
export function matchesExercise(exercise, query) {
  const q = query.trim().toLowerCase();
  return [
    exercise.name,
    exerciseNameLabel(exercise.name, 'it'),
    exercise.muscle_group,
    GROUPS[exercise.muscle_group],
    ...(exercise.synonyms || []).map((item) => item.synonym ?? item),
  ].some((text) => String(text || '').toLowerCase().includes(q));
}
