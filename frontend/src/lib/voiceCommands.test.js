import { describe, expect, it } from 'vitest';

import {
  looksLikeWorkoutCommand,
  matchChoice,
  matchLocalCommand,
  normalizeUtterance,
} from './voiceCommands.js';

describe('voice local commands', () => {
  it('normalizes accents, case and punctuation', () => {
    expect(normalizeUtterance('Sì, Annulla!')).toBe('si annulla');
    expect(normalizeUtterance('62.5 kg.')).toBe('62.5 kg');
  });

  it('matches fixed commands with fillers', () => {
    expect(matchLocalCommand('Fine serie')).toEqual({ type: 'finish_set' });
    expect(matchLocalCommand('ok fine serie')).toEqual({ type: 'finish_set' });
    expect(matchLocalCommand('serie finita')).toEqual({ type: 'finish_set' });
    expect(matchLocalCommand('fine allenamento')).toEqual({ type: 'finish_workout' });
    expect(matchLocalCommand('Annulla')).toEqual({ type: 'undo' });
    expect(matchLocalCommand('sì')).toEqual({ type: 'yes' });
    expect(matchLocalCommand('no')).toEqual({ type: 'no' });
    expect(matchLocalCommand('stop voce')).toEqual({ type: 'stop_voice' });
    expect(matchLocalCommand('set done')).toEqual({ type: 'finish_set' });
  });

  it('does not trigger inside longer sentences', () => {
    expect(matchLocalCommand('ieri ho annulla to la cena')).toBeNull();
    expect(matchLocalCommand('annulla la prenotazione del ristorante')).toBeNull();
    expect(matchLocalCommand('a fine serie mi riposo sempre due minuti')).toBeNull();
    expect(matchLocalCommand('panca piana 3 serie da 10 a 60 kg')).toBeNull();
    expect(matchLocalCommand('no non ci vengo stasera')).toBeNull();
  });

  it('parses spoken choices within range', () => {
    expect(matchChoice('uno', 3)).toBe(0);
    expect(matchChoice('il secondo', 3)).toBe(1);
    expect(matchChoice('3', 3)).toBe(2);
    expect(matchChoice('tre', 2)).toBeNull();
    expect(matchChoice('panca', 3)).toBeNull();
  });

  it('keyword gate keeps workout phrases and drops chatter', () => {
    expect(looksLikeWorkoutCommand('panca piana 3 serie da 10 a 60 kg')).toBe(true);
    expect(looksLikeWorkoutCommand('dieci a sessanta')).toBe(true);
    expect(looksLikeWorkoutCommand('panca sedici')).toBe(true);
    expect(looksLikeWorkoutCommand('squat centoventi')).toBe(true);
    expect(looksLikeWorkoutCommand('settantacinque')).toBe(true);
    expect(looksLikeWorkoutCommand('aggiungi squat')).toBe(true);
    expect(looksLikeWorkoutCommand('stesso peso')).toBe(true);
    expect(looksLikeWorkoutCommand('cinque chili in più')).toBe(true);
    expect(looksLikeWorkoutCommand('bench press', ['Bench Press'])).toBe(true);
    expect(looksLikeWorkoutCommand('ciao come stai')).toBe(false);
    expect(looksLikeWorkoutCommand('hai visto la partita ieri')).toBe(false);
    expect(looksLikeWorkoutCommand('')).toBe(false);
  });
});
