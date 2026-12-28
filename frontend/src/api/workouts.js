import client from './axiosClient.js';
import { localId } from '../offline/workoutStore.js';
import {
  createLocalWorkout, editLocalWorkout, getLocalWorkout, listLocalWorkouts, remoteWorkoutId,
} from '../offline/workouts.js';

export const listWorkouts = listLocalWorkouts;
export const getWorkout = getLocalWorkout;
export const createWorkout = createLocalWorkout;

export function patchWorkout(id, payload) {
  return editLocalWorkout(id, (_, workout) => Object.assign(workout, payload));
}

export function deleteWorkout(id) {
  return editLocalWorkout(id, (row) => { row.workout = null; });
}

export function completeWorkout(id) {
  return editLocalWorkout(id, (_, workout) => {
    workout.ended_at ??= new Date().toISOString();
    return workout;
  });
}

export function addWorkoutExercise(id, exercise) {
  return editLocalWorkout(id, (_, workout) => {
    const item = { id: localId(), exercise, order_index: workout.exercises.length, sets: [] };
    workout.exercises.push(item);
    return item;
  });
}

/** Undo of a removal: the same exercise, sets included, back in its place. */
export function restoreWorkoutExercise(id, removed) {
  return editLocalWorkout(id, (_, workout) => {
    const item = { ...removed, id: localId(), sets: removed.sets.map((set) => ({ ...set, id: localId() })) };
    workout.exercises.splice(removed.order_index, 0, item);
    workout.exercises = workout.exercises.map((exercise, index) => ({ ...exercise, order_index: index }));
    return item;
  });
}

export function deleteWorkoutExercise(id, exerciseId) {
  return editLocalWorkout(id, (_, workout) => {
    workout.exercises = workout.exercises
      .filter((item) => item.id !== exerciseId)
      .map((item, index) => ({ ...item, order_index: index }));
  });
}

export function reorderWorkoutExercises(id, exerciseIds) {
  return editLocalWorkout(id, (_, workout) => {
    const position = (item) => {
      const index = exerciseIds.indexOf(item.id);
      return index < 0 ? exerciseIds.length : index; // unknown ones stay last
    };
    workout.exercises = [...workout.exercises]
      .sort((a, b) => position(a) - position(b))
      .map((item, index) => ({ ...item, order_index: index }));
  });
}

export async function saveWorkoutAsTemplate(id, name) {
  return client.post('/workouts/' + await remoteWorkoutId(id) + '/save-as-template', name ? { name } : undefined);
}
