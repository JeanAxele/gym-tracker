// Workouts / Session API.
// Live Session edits use PATCH + granular child routes. Backend PUT remains
// as unused compatibility debt and is not called from the frontend.

import client from './axiosClient.js';
import { offlineQueue } from '../lib/offlineQueue.js';

export async function listWorkouts() {
  return client.get('/workouts');
}

export async function getWorkout(id) {
  return client.get(`/workouts/${id}`);
}

export async function createWorkout(payload) {
  return client.post('/workouts', payload);
}

export async function patchWorkout(id, payload) {
  return client.patch(`/workouts/${id}`, payload);
}

export async function deleteWorkout(id) {
  return client.delete(`/workouts/${id}`);
}

export const rawCompleteWorkout = (id) => client.post(`/workouts/${id}/complete`);

// Offline-tolerant: queued and replayed when the connection returns. The
// optimistic result only carries what the callers need to leave the editor.
export async function completeWorkout(id) {
  try {
    return await rawCompleteWorkout(id);
  } catch (err) {
    if (!err?.isNetworkError) throw err;
    offlineQueue.enqueueComplete(Number(id));
    return { id: Number(id), ended_at: new Date().toISOString(), offline: true };
  }
}

export async function addWorkoutExercise(workoutId, payload) {
  return client.post(`/workouts/${workoutId}/exercises`, payload);
}

export async function deleteWorkoutExercise(workoutExerciseId) {
  return client.delete(`/workout-exercises/${workoutExerciseId}`);
}

export async function saveWorkoutAsTemplate(workoutId, name) {
  const body = name ? { name } : undefined;
  return client.post(`/workouts/${workoutId}/save-as-template`, body);
}
