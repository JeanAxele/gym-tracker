// Granular Set APIs (Phase 5 surface).
// POST /sets and PUT /sets/{id} do not exist — do not reintroduce them.
//
// Writes are offline-tolerant: when the server is unreachable the change is
// queued (src/lib/offlineQueue.js) and an optimistic result is returned so the
// editor keeps working. The queue is replayed by src/offline/sync.js.

import client from './axiosClient.js';
import { offlineQueue, isTempId } from '../lib/offlineQueue.js';

// Raw, non-queueing calls (used by the sync replay).
export const rawSets = {
  create: (workoutExerciseId, payload) =>
    client.post(`/workout-exercises/${workoutExerciseId}/sets`, payload),
  patch: (setId, payload) => client.patch(`/sets/${setId}`, payload),
  remove: (setId) => client.delete(`/sets/${setId}`),
};

export async function createSet(workoutExerciseId, payload) {
  try {
    return await rawSets.create(workoutExerciseId, payload);
  } catch (err) {
    if (!err?.isNetworkError) throw err;
    const tempId = offlineQueue.enqueueCreate(workoutExerciseId, payload);
    return { ...payload, id: tempId, workout_exercise_id: workoutExerciseId, offline: true };
  }
}

export async function patchSet(setId, payload) {
  const id = offlineQueue.resolveId(setId);
  if (isTempId(id)) {
    // Temp id that has not reached the server yet.
    offlineQueue.enqueuePatch(id, payload);
    return { ...payload, id, offline: true };
  }
  try {
    return await rawSets.patch(id, payload);
  } catch (err) {
    if (!err?.isNetworkError) throw err;
    offlineQueue.enqueuePatch(id, payload);
    return { ...payload, id, offline: true };
  }
}

export async function deleteSet(setId) {
  const id = offlineQueue.resolveId(setId);
  if (isTempId(id)) {
    offlineQueue.enqueueDelete(id);
    return null;
  }
  try {
    return await rawSets.remove(id);
  } catch (err) {
    if (!err?.isNetworkError) throw err;
    offlineQueue.enqueueDelete(id);
    return null;
  }
}

export async function reorderSets(workoutExerciseId, ids) {
  return client.post(`/workout-exercises/${workoutExerciseId}/sets/reorder`, {
    ids,
  });
}
