import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { formatVolume } from './history.js';
import { setLanguage } from './i18n.js';
import { exerciseNameLabel, matchesExercise, muscleGroupLabel } from './exerciseNames.js';
import { serverMessage } from './serverMessages.js';

describe('Italian labels', () => {
  beforeEach(() => setLanguage('it'));
  afterEach(() => setLanguage('en'));

  it('uses the original names and messages in English', () => {
    setLanguage('en');
    expect(exerciseNameLabel('Bench Press')).toBe('Bench Press');
    expect(serverMessage('Set not found')).toBe('Set not found');
    expect(exerciseNameLabel('Bench Press', 'it')).toBe('Panca piana'); // the voice can differ
  });

  it('formats numbers the Italian way', () => {
    expect(formatVolume(1620)).toBe('1.620 kg');
  });

  it('translates the catalog and leaves personal names alone', () => {
    expect(exerciseNameLabel('Bench Press')).toBe('Panca piana');
    expect(exerciseNameLabel('Panca di Marco')).toBe('Panca di Marco');
    expect(exerciseNameLabel('constructor')).toBe('constructor');
    expect(muscleGroupLabel('Boxing')).toBe('Boxe');
  });

  it('finds an exercise by either name, group or synonym', () => {
    const bag = { name: 'Heavy Bag', muscle_group: 'Boxing', synonyms: [{ synonym: 'Punching Bag' }] };
    for (const query of ['sacco', 'heavy', 'BOXE', 'punching ']) expect(matchesExercise(bag, query)).toBe(true);
    expect(matchesExercise(bag, 'panca')).toBe(false);
  });

  it('translates server messages and keeps unknown ones', () => {
    expect(serverMessage('Invalid email or password')).toBe('Email o password non corretti.');
    expect(serverMessage("An exercise named 'x' already exists in your exercises")).toBe('Esiste già un esercizio “x”.');
    expect(serverMessage('email: value is not a valid email address: The part after the @-sign is not valid.'))
      .toBe('Inserisci un’email valida');
    expect(serverMessage('Something new')).toBe('Something new');
    expect(serverMessage(undefined)).toBeUndefined();
  });
});
