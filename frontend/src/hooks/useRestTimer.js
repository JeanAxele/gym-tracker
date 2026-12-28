import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getOwnRests, getRestSeconds, loadRunning, saveRunning, secondsLeft, setOwnRest, setRestSeconds,
} from '@/lib/restTimer.js';
import { beep, unlockAudio } from '@/lib/sound.js';

// Not worth an alert when the phone was asleep long past the end.
const LATE_MS = 10_000;

export default function useRestTimer(workoutId, onEnd) {
  const [length, setLength] = useState(getRestSeconds);
  const [own, setOwn] = useState(getOwnRests);
  const [endAt, setEndAt] = useState(() => loadRunning(workoutId));
  const [left, setLeft] = useState(() => (endAt ? secondsLeft(endAt) : 0));
  const alerted = useRef(false);
  const ended = useRef(onEnd);
  ended.current = onEnd;

  const run = useCallback((next) => {
    alerted.current = false;
    saveRunning(workoutId, next);
    setEndAt(next);
    setLeft(next ? secondsLeft(next) : 0);
  }, [workoutId]);

  const startFor = useCallback((seconds) => {
    if (!seconds) return;
    unlockAudio();
    run(Date.now() + seconds * 1000);
  }, [run]);
  /** After a set of this exercise: its own rest, or the general one. */
  const lengthFor = (exerciseId) => own[exerciseId] ?? length;
  const start = (exerciseId) => startFor(lengthFor(exerciseId));
  const chooseFor = (exerciseId, seconds) => setOwn(setOwnRest(exerciseId, seconds));

  const stop = useCallback(() => run(null), [run]);
  const adjust = (seconds) => run(Math.max(Date.now(), endAt) + seconds * 1000);
  const choose = (seconds) => {
    setRestSeconds(seconds);
    setLength(seconds);
    if (!seconds) stop();
  };

  useEffect(() => {
    if (!endAt) return undefined;
    const tick = () => {
      const remaining = secondsLeft(endAt);
      setLeft(remaining);
      if (remaining > 0 || alerted.current) return;
      alerted.current = true;
      saveRunning(workoutId, null);
      if (Date.now() - endAt >= LATE_MS) return;
      beep(2);
      ended.current?.();
    };
    tick();
    const timer = window.setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [endAt, workoutId]);

  return { length, choose, own, lengthFor, chooseFor, visible: endAt != null, left, start, startFor, stop, adjust };
}
