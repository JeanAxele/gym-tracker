// Hands-free workout mode: continuous listening + spoken feedback + screen
// wake lock, wired to the voice session controller (src/lib/voiceSession.js).
// Online only: going offline turns it off and manual entry keeps working.

import { useCallback, useEffect, useRef, useState } from 'react';

import { executeAssistant, interpretAssistant } from '@/api/assistant.js';
import { deleteSet } from '@/api/sets.js';
import { deleteWorkoutExercise } from '@/api/workouts.js';
import useOnlineStatus from '@/hooks/useOnlineStatus.js';
import { createContinuousListener, isSpeechSupported } from '@/lib/speech.js';
import { speak, stopSpeaking } from '@/lib/tts.js';
import { createVoiceSession, voiceText } from '@/lib/voiceSession.js';
import { createWakeLock } from '@/lib/wakeLock.js';

const IDLE_OFF_MS = 10 * 60 * 1000;

const EMPTY = {
  busy: false,
  plan: null,
  finishPending: false,
  choices: null,
  canUndo: false,
  lastHeard: '',
  lastSpoken: '',
  lastIgnored: '',
};

export default function useVoiceWorkout({
  workoutId,
  locale,
  getExerciseNames,
  onWorkoutChanged,
  onFinished,
}) {
  const online = useOnlineStatus();
  const [supported] = useState(() => isSpeechSupported());
  const [active, setActive] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [interim, setInterim] = useState('');
  const [wakeLockHeld, setWakeLockHeld] = useState(false);
  const [error, setError] = useState(null);
  const [state, setState] = useState(EMPTY);

  const activeRef = useRef(false);
  const sessionRef = useRef(null);
  const listenerRef = useRef(null);
  const wakeLockRef = useRef(null);
  const idleRef = useRef(null);
  const callbacks = useRef({});
  callbacks.current = { getExerciseNames, onWorkoutChanged, onFinished };

  const stop = useCallback(() => {
    activeRef.current = false;
    clearTimeout(idleRef.current);
    listenerRef.current?.stop();
    listenerRef.current = null;
    sessionRef.current?.dispose();
    sessionRef.current = null;
    wakeLockRef.current?.disable();
    wakeLockRef.current = null;
    setActive(false);
    setListening(false);
    setSpeaking(false);
    setInterim('');
  }, []);

  // Speak with the mic paused, so the recognizer does not hear the app.
  const talk = useCallback(
    async (text) => {
      const listener = listenerRef.current;
      listener?.pause();
      setSpeaking(true);
      try {
        await speak(text, { locale });
      } finally {
        setSpeaking(false);
        if (activeRef.current) listener?.resume();
      }
    },
    [locale]
  );

  // Say a last message, then shut down (used by stop/idle/offline paths).
  const sayAndStop = useCallback(
    async (text) => {
      listenerRef.current?.stop();
      try {
        await speak(text, { locale });
      } finally {
        stop();
      }
    },
    [locale, stop]
  );

  const bumpIdle = useCallback(() => {
    clearTimeout(idleRef.current);
    idleRef.current = setTimeout(() => {
      if (activeRef.current) sayAndStop(voiceText(locale).idle);
    }, IDLE_OFF_MS);
  }, [locale, sayAndStop]);

  const start = useCallback(() => {
    if (activeRef.current || !supported || !online) return;
    setError(null);
    setState(EMPTY);

    const session = createVoiceSession({
      workoutId,
      locale,
      api: {
        interpret: interpretAssistant,
        execute: executeAssistant,
        deleteSet,
        deleteWorkoutExercise,
      },
      speak: talk,
      onChange: setState,
      getExerciseNames: () => callbacks.current.getExerciseNames?.() || [],
      onWorkoutChanged: () => callbacks.current.onWorkoutChanged?.(),
      onFinished: () => {
        stop();
        callbacks.current.onFinished?.();
      },
      onConnectionLost: () => stop(),
      onStopRequested: () => sayAndStop(voiceText(locale).stopped),
    });

    const listener = createContinuousListener({
      locale,
      onFinal: (text) => {
        setInterim('');
        bumpIdle();
        session.handleTranscript(text);
      },
      onInterim: setInterim,
      onStateChange: () => setListening(Boolean(listenerRef.current?.listening)),
      onError: (code) => {
        if (!activeRef.current) return;
        if (code === 'network') {
          sayAndStop(voiceText(locale).connectionLost);
        } else {
          setError(code);
          stop();
        }
      },
    });
    if (!listener) {
      setError('unavailable');
      return;
    }

    const wakeLock = createWakeLock({ onChange: setWakeLockHeld });
    sessionRef.current = session;
    listenerRef.current = listener;
    wakeLockRef.current = wakeLock;
    activeRef.current = true;
    setActive(true);
    wakeLock.enable();
    listener.start();
    bumpIdle();
    // Spoken from the click handler chain: unlocks TTS on Android.
    session.announce(voiceText(locale).started);
  }, [bumpIdle, locale, online, sayAndStop, stop, supported, talk, workoutId]);

  // Offline → voice off; manual entry (and the offline queue) keeps working.
  useEffect(() => {
    if (active && !online) sayAndStop(voiceText(locale).connectionLost);
  }, [active, online, locale, sayAndStop]);

  // Chrome kills recognition in a hidden tab: pause there, resume on return.
  useEffect(() => {
    if (!active) return undefined;
    const onVisibility = () => {
      const listener = listenerRef.current;
      if (!listener) return;
      if (document.visibilityState === 'visible') listener.resume();
      else listener.pause();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [active]);

  useEffect(
    () => () => {
      stopSpeaking();
      stop();
    },
    [stop]
  );

  return {
    supported,
    online,
    active,
    listening,
    speaking,
    interim,
    wakeLockHeld,
    wakeLockSupported: typeof navigator !== 'undefined' && Boolean(navigator.wakeLock),
    error,
    state,
    start,
    stop,
  };
}
