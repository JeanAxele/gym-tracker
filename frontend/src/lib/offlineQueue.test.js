import { describe, expect, it, vi } from 'vitest';
import { createQueue, isTempId } from './offlineQueue.js';

const mem = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
};
const netErr = () => Object.assign(new Error('Network Error'), { isNetworkError: true });

describe('offlineQueue', () => {
  it('creates temp ids and folds patches into a pending create', () => {
    const q = createQueue(mem());
    const id = q.enqueueCreate(5, { reps: 8, weight_kg: 50 });
    expect(isTempId(id)).toBe(true);
    q.enqueuePatch(id, { reps: 10 });
    expect(q.pendingCount()).toBe(1);
  });

  it('drops a create entirely when the temp set is deleted', () => {
    const q = createQueue(mem());
    const id = q.enqueueCreate(5, { reps: 8 });
    q.enqueueDelete(id);
    expect(q.pendingCount()).toBe(0);
  });

  it('coalesces consecutive patches and replaces patches by delete', () => {
    const q = createQueue(mem());
    q.enqueuePatch(7, { reps: 8 });
    q.enqueuePatch(7, { weight_kg: 60 });
    expect(q.pendingCount()).toBe(1);
    q.enqueueDelete(7);
    expect(q.pendingCount()).toBe(1);
  });

  it('flushes in order and maps temp ids to real ids', async () => {
    const q = createQueue(mem());
    const tmp = q.enqueueCreate(5, { reps: 8 });
    q.enqueueComplete(9);
    const api = {
      createSet: vi.fn().mockResolvedValue({ id: 101 }),
      patchSet: vi.fn(),
      deleteSet: vi.fn(),
      complete: vi.fn().mockResolvedValue({}),
    };
    const res = await q.flush(api);
    expect(res).toEqual({ flushed: 2, stopped: false, remaining: 0 });
    expect(api.createSet).toHaveBeenCalledWith(5, { reps: 8 });
    expect(api.complete).toHaveBeenCalledWith(9);
    expect(q.resolveId(tmp)).toBe(101);
  });

  it('rewrites later ops that referenced a temp id after create is flushed', async () => {
    const q = createQueue(mem());
    const tmp = q.enqueueCreate(5, { reps: 8 });
    // simulate a patch arriving after the create already went out
    const api = {
      createSet: vi.fn().mockResolvedValue({ id: 55 }),
      patchSet: vi.fn().mockResolvedValue({}),
      deleteSet: vi.fn(),
      complete: vi.fn(),
    };
    await q.flush(api);
    q.enqueuePatch(tmp, { reps: 12 });
    await q.flush(api);
    expect(api.patchSet).toHaveBeenCalledWith(55, { reps: 12 });
  });

  it('stops on network error and keeps the op', async () => {
    const q = createQueue(mem());
    q.enqueueCreate(5, { reps: 8 });
    const api = { createSet: vi.fn().mockRejectedValue(netErr()) };
    const res = await q.flush(api);
    expect(res.stopped).toBe(true);
    expect(q.pendingCount()).toBe(1);
  });

  it('moves server-rejected ops to failed and continues', async () => {
    const q = createQueue(mem());
    q.enqueuePatch(1, { reps: 0 });
    q.enqueueComplete(2);
    const api = {
      patchSet: vi.fn().mockRejectedValue(Object.assign(new Error('422'), { status: 422 })),
      complete: vi.fn().mockResolvedValue({}),
    };
    const res = await q.flush(api);
    expect(res.stopped).toBe(false);
    expect(q.failed()).toHaveLength(1);
    expect(q.pendingCount()).toBe(0);
  });
});
