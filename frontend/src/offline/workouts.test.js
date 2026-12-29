import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const storage = new Map();

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: false });
  vi.stubGlobal('localStorage', {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  storage.clear();
});

// The server refuses an end before the start, and the workout could never sync again.
it('a phone clock moved back during the workout cannot end it before its start', async () => {
  const { setToken } = await import('../utils/storage.js');
  const { setLocalProfile } = await import('./snapshots.js');
  const { completeWorkout, createWorkout } = await import('../api/workouts.js');
  setToken('token');
  setLocalProfile({ id: 1, email: 'a@example.com' });

  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-29T10:00:00Z') });
  const { id } = await createWorkout({ name: 'Clock' });
  vi.setSystemTime(new Date('2026-12-29T09:58:00Z'));
  expect((await completeWorkout(id)).ended_at).toBe('2026-12-29T10:00:00.000Z');
});
