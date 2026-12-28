import { describe, expect, it } from 'vitest';
import {
  advance, buildPhases, isOver, loadRoundConfig, millisLeft, pause, phaseOf, resume, skip, startRounds,
} from './rounds.js';

const config = { rounds: 2, work: 30, pause: 10 };

describe('round timer', () => {
  it('has no pause after the last round, or when the pause is zero', () => {
    expect(buildPhases(config).map((p) => p.kind)).toEqual(['prepare', 'work', 'pause', 'work']);
    expect(buildPhases({ ...config, pause: 0 }).map((p) => p.kind)).toEqual(['prepare', 'work', 'work']);
  });

  it('catches up exactly when the phone slept through several phases', () => {
    const start = startRounds(config, 0);
    const late = advance(start, 55_000); // 10 prepare + 30 work + 10 pause + 5 into round 2
    expect(late.finished).toEqual([30]);
    expect(phaseOf(late.state)).toMatchObject({ kind: 'work', round: 2 });
    expect(millisLeft(late.state, 55_000)).toBe(25_000);
    const end = advance(start, 999_000);
    expect(end.finished).toEqual([30, 30]);
    expect(isOver(end.state)).toBe(true);
  });

  it('logs the time really done when a round ends early, nothing for the preparation', () => {
    const prepared = skip(startRounds(config, 0), 2_000);
    expect(prepared.finished).toEqual([]);
    const early = skip(prepared.state, 14_000);
    expect(early.finished).toEqual([12]);
    expect(phaseOf(early.state).kind).toBe('pause');
  });

  it('does not run while paused', () => {
    const working = advance(startRounds(config, 0), 20_000).state;
    const stopped = pause(working, 20_000);
    expect(advance(stopped, 500_000)).toEqual({ state: stopped, finished: [] });
    expect(skip(stopped, 500_000).finished).toEqual([10]);
    expect(millisLeft(resume(stopped, 500_000), 501_000)).toBe(19_000);
  });

  it('falls back to defaults without storage', () => {
    expect(loadRoundConfig('Boxing')).toEqual({ rounds: 3, work: 180, pause: 60 });
    expect(loadRoundConfig(undefined).work).toBe(60);
  });
});
