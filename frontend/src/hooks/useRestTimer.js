import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getRestSeconds, loadRunning, saveRunning, secondsLeft, setRestSeconds,
} from '@/lib/restTimer.js';

// Not worth an alert when the phone was asleep long past the end.
const LATE_MS = 10_000;

let audio;
function unlockAudio() {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    void audio.resume?.();
  } catch {
    /* no sound: the bar and the vibration remain */
  }
}

function alertUser() {
  navigator.vibrate?.([300, 120, 300]);
  if (audio?.state !== 'running') return;
  for (const offset of [0, 0.25]) {
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.frequency.value = 880;
    gain.gain.value = 0.2;
    tone.connect(gain).connect(audio.destination);
    tone.start(audio.currentTime + offset);
    tone.stop(audio.currentTime + offset + 0.15);
  }
}

export default function useRestTimer(workoutId) {
  const [length, setLength] = useState(getRestSeconds);
  const [endAt, setEndAt] = useState(() => loadRunning(workoutId));
  const [left, setLeft] = useState(() => (endAt ? secondsLeft(endAt) : 0));
  const alerted = useRef(false);

  const run = useCallback((next) => {
    alerted.current = false;
    saveRunning(workoutId, next);
    setEndAt(next);
    setLeft(next ? secondsLeft(next) : 0);
  }, [workoutId]);

  const start = useCallback(() => {
    if (!length) return;
    unlockAudio();
    run(Date.now() + length * 1000);
  }, [length, run]);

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
      if (Date.now() - endAt < LATE_MS) alertUser();
    };
    tick();
    const timer = window.setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [endAt, workoutId]);

  return { length, choose, visible: endAt != null, left, start, stop, adjust };
}
