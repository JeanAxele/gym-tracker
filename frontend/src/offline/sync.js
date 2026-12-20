// Wires the offline queue to the browser: replay on startup, when the network
// comes back, and when the tab becomes visible again.

import { offlineQueue } from '../lib/offlineQueue.js';
import { rawSets } from '../api/sets.js';
import { rawCompleteWorkout } from '../api/workouts.js';
import { getToken } from '../utils/storage.js';

let running = false;

export async function syncNow() {
  if (running || !getToken() || offlineQueue.pendingCount() === 0) return null;
  running = true;
  try {
    const result = await offlineQueue.flush({
      createSet: rawSets.create,
      patchSet: rawSets.patch,
      deleteSet: rawSets.remove,
      complete: rawCompleteWorkout,
    });
    if (result.flushed > 0 && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('offline:synced'));
    }
    return result;
  } finally {
    running = false;
  }
}

export function startSync() {
  if (typeof window === 'undefined') return;
  window.addEventListener('online', syncNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncNow();
  });
  syncNow();
}
