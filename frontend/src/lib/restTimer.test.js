import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatClock, getOwnRests, getRestSeconds, setOwnRest, loadRunning, saveRunning, secondsLeft, setRestSeconds,
} from './restTimer.js';

describe('rest timer', () => {
  beforeEach(() => {
    const store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
      removeItem: (key) => store.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('defaults to 90 seconds and keeps "off" distinct from "never chosen"', () => {
    expect(getRestSeconds()).toBe(90);
    setRestSeconds(0);
    expect(getRestSeconds()).toBe(0);
    localStorage.setItem('gym.rest-seconds', 'abc');
    expect(getRestSeconds()).toBe(90);
  });

  it('keeps a different rest for single exercises', () => {
    expect(setOwnRest(4, 180)).toEqual({ 4: 180 });
    expect(setOwnRest(7, 0)).toEqual({ 4: 180, 7: 0 }); // "off" is a choice
    expect(setOwnRest(4, null)).toEqual({ 7: 0 });
    expect(getOwnRests()).toEqual({ 7: 0 });
    localStorage.setItem('gym.rest-by-exercise', '{"1":"x","2":-5,"3":60}');
    expect(getOwnRests()).toEqual({ 3: 60 });
    localStorage.setItem('gym.rest-by-exercise', 'broken');
    expect(getOwnRests()).toEqual({});
  });

  it('resumes only the same workout and only before the end', () => {
    saveRunning(-5, 10_000);
    expect(loadRunning('-5', 9_000)).toBe(10_000);
    expect(loadRunning('-5', 10_000)).toBeNull();
    expect(loadRunning('7', 9_000)).toBeNull();
    saveRunning(-5, null);
    expect(loadRunning('-5', 9_000)).toBeNull();
  });

  it('counts whole seconds and formats them', () => {
    expect(secondsLeft(10_000, 8_999)).toBe(2);
    expect(secondsLeft(10_000, 12_000)).toBe(0);
    expect(formatClock(90)).toBe('1:30');
    expect(formatClock(5)).toBe('0:05');
  });
});
