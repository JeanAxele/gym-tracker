import { useEffect, useRef, useState } from 'react';
import {
  advance, isOver, millisLeft, pause, phaseOf, resume, skip, startRounds,
} from '@/lib/rounds.js';
import { beep, unlockAudio } from '@/lib/sound.js';
import { createWakeLock } from '@/lib/wakeLock.js';

const announce = (phase) => {
  if (!phase) beep(3, { length: 0.4 });
  else if (phase.kind === 'work') beep(1, { length: 0.7 });
  else beep(3);
};

/** Runs one round session. `onRound(seconds)` is called once for every round done. */
export default function useRoundTimer(onRound) {
  const [state, setState] = useState(null);
  const [now, setNow] = useState(0);
  const current = useRef(null);
  const warned = useRef(-1);
  const report = useRef(onRound);
  report.current = onRound;

  const apply = ({ state: next, finished }, time) => {
    const changed = next.index !== current.current?.index;
    current.current = next;
    setState(next);
    setNow(time);
    if (changed) announce(phaseOf(next));
    finished.forEach((seconds) => report.current(seconds));
  };

  const running = Boolean(state) && !isOver(state);

  useEffect(() => {
    if (!running) return undefined;
    const lock = createWakeLock();
    void lock.enable();
    const tick = () => {
      const time = Date.now();
      apply(advance(current.current, time), time);
      const phase = phaseOf(current.current);
      const left = millisLeft(current.current, time);
      // Boxing habit: a double knock ten seconds before the bell.
      if (phase?.kind === 'work' && phase.seconds >= 60 && left <= 10_000
          && warned.current !== current.current.index && current.current.pausedLeft == null) {
        warned.current = current.current.index;
        beep(2, { frequency: 440, length: 0.1 });
      }
    };
    const timer = window.setInterval(tick, 200);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      void lock.disable();
    };
  }, [running]);

  const change = (step) => () => {
    const time = Date.now();
    apply(step(current.current, time), time);
  };

  return {
    phase: state ? phaseOf(state) : null,
    active: Boolean(state),
    over: Boolean(state) && isOver(state),
    paused: state?.pausedLeft != null,
    rounds: state?.rounds ?? 0,
    left: state ? Math.ceil(millisLeft(state, now) / 1000) : 0,
    start: (config) => {
      unlockAudio();
      warned.current = -1;
      const time = Date.now();
      current.current = startRounds(config, time);
      setState(current.current);
      setNow(time);
    },
    next: change(skip),
    toggle: change((value, time) => ({
      state: value.pausedLeft == null ? pause(value, time) : resume(value, time), finished: [],
    })),
    stop: () => {
      current.current = null;
      setState(null);
    },
  };
}
