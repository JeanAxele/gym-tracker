// Offline write queue for the live workout session.
//
// Scope (deliberately narrow): Set create / patch / delete and "complete
// workout". Everything else (adding exercises, templates, auth) still needs the
// network. The queue is storage-injected so it is unit-testable in Node.
//
// Temp ids: a Set created offline gets a client id `tmp-<n>`. Later edits to it
// are folded into the pending create; once the create is flushed the temp id is
// remembered in `idMap` so stale UI state (which still holds the temp id) keeps
// resolving to the real server id.

const KEY = 'gym.offlineQueue.v1';

export const TEMP_PREFIX = 'tmp-';
export const isTempId = (id) => typeof id === 'string' && id.startsWith(TEMP_PREFIX);

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => void data.set(k, String(v)),
    removeItem: (k) => void data.delete(k),
  };
}

function defaultStorage() {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* privacy mode */
  }
  return memoryStorage();
}

export function createQueue(storage = defaultStorage()) {
  const listeners = new Set();

  const load = () => {
    try {
      const raw = storage.getItem(KEY);
      if (!raw) return { seq: 0, ops: [], idMap: {}, failed: [] };
      const parsed = JSON.parse(raw);
      return {
        seq: parsed.seq || 0,
        ops: parsed.ops || [],
        idMap: parsed.idMap || {},
        failed: parsed.failed || [],
      };
    } catch {
      return { seq: 0, ops: [], idMap: {}, failed: [] };
    }
  };

  const save = (state) => {
    try {
      storage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* quota: keep going, in-memory state is lost only on reload */
    }
    listeners.forEach((fn) => fn());
  };

  const resolveId = (id) => {
    const { idMap } = load();
    return idMap[id] ?? id;
  };

  const findCreate = (ops, tempId) =>
    ops.find((o) => o.op === 'createSet' && o.tempId === tempId);

  return {
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    resolveId,

    reset() {
      try {
        storage.removeItem(KEY);
      } catch {
        /* ignore */
      }
      listeners.forEach((fn) => fn());
    },

    pendingCount: () => load().ops.length,
    failed: () => load().failed,
    clearFailed() {
      const s = load();
      s.failed = [];
      save(s);
    },

    enqueueCreate(workoutExerciseId, payload) {
      const s = load();
      s.seq += 1;
      const tempId = `${TEMP_PREFIX}${s.seq}`;
      s.ops.push({ op: 'createSet', tempId, workoutExerciseId, payload });
      save(s);
      return tempId;
    },

    enqueuePatch(setId, payload) {
      const s = load();
      const id = s.idMap[setId] ?? setId;
      const create = isTempId(id) ? findCreate(s.ops, id) : null;
      if (create) {
        create.payload = { ...create.payload, ...payload };
      } else {
        const last = s.ops[s.ops.length - 1];
        if (last && last.op === 'patchSet' && last.setId === id) {
          last.payload = { ...last.payload, ...payload };
        } else {
          s.ops.push({ op: 'patchSet', setId: id, payload });
        }
      }
      save(s);
    },

    enqueueDelete(setId) {
      const s = load();
      const id = s.idMap[setId] ?? setId;
      if (isTempId(id) && findCreate(s.ops, id)) {
        // Never reached the server: just forget it.
        s.ops = s.ops.filter((o) => o.tempId !== id);
      } else {
        s.ops = s.ops.filter((o) => !(o.op === 'patchSet' && o.setId === id));
        s.ops.push({ op: 'deleteSet', setId: id });
      }
      save(s);
    },

    enqueueComplete(workoutId) {
      const s = load();
      if (!s.ops.some((o) => o.op === 'complete' && o.workoutId === workoutId)) {
        s.ops.push({ op: 'complete', workoutId });
        save(s);
      }
    },

    // Replays ops in order. `api` = { createSet, patchSet, deleteSet, complete }
    // (raw, non-queueing calls). Network errors stop the run and keep the op.
    // Any other error (4xx/validation) drops the op into `failed` and goes on.
    async flush(api) {
      let flushed = 0;
      for (;;) {
        const s = load();
        const op = s.ops[0];
        if (!op) break;
        try {
          if (op.op === 'createSet') {
            const created = await api.createSet(
              s.idMap[op.workoutExerciseId] ?? op.workoutExerciseId,
              op.payload
            );
            const s2 = load();
            s2.idMap[op.tempId] = created.id;
            s2.ops.shift();
            for (const rest of s2.ops) {
              if (rest.setId === op.tempId) rest.setId = created.id;
            }
            save(s2);
          } else if (op.op === 'patchSet') {
            await api.patchSet(op.setId, op.payload);
            const s2 = load();
            s2.ops.shift();
            save(s2);
          } else if (op.op === 'deleteSet') {
            await api.deleteSet(op.setId);
            const s2 = load();
            s2.ops.shift();
            save(s2);
          } else if (op.op === 'complete') {
            await api.complete(op.workoutId);
            const s2 = load();
            s2.ops.shift();
            save(s2);
          } else {
            const s2 = load();
            s2.ops.shift();
            save(s2);
          }
          flushed += 1;
        } catch (err) {
          if (err?.isNetworkError || err?.status === 401) {
            return { flushed, stopped: true, remaining: load().ops.length };
          }
          const s2 = load();
          s2.ops.shift();
          s2.failed.push({ op, error: err?.message || 'Sync failed' });
          save(s2);
        }
      }
      return { flushed, stopped: false, remaining: 0 };
    },
  };
}

export const offlineQueue = createQueue();
