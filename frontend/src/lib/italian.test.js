import { describe, expect, it } from 'vitest';
import { exerciseNameLabel, matchesExercise, muscleGroupLabel } from './exerciseNames.js';
import { serverMessage } from './serverMessages.js';

describe('Italian labels', () => {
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
    expect(serverMessage('Something new')).toBe('Something new');
    expect(serverMessage(undefined)).toBeUndefined();
  });
});
