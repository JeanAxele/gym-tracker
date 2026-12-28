import { useEffect, useState } from 'react';
import { localHistory, subscribeToSync } from '@/offline/workouts.js';

// Every workout stored on this phone, refreshed when a download or a sync ends.
export default function useLocalHistory() {
  const [history, setHistory] = useState([]);
  useEffect(() => {
    let active = true;
    const load = () => {
      void localHistory().then((rows) => active && setHistory(rows)).catch(() => {});
    };
    load();
    const unsubscribe = subscribeToSync(load);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  return history;
}
