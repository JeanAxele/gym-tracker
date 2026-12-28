// Hands-free workout mode: continuous listening + spoken feedback + screen
// wake lock, wired to the voice session controller (src/lib/voiceSession.js).
// Online only: going offline turns it off and manual entry keeps working.
//
// Offline-first editor (src/offline/*): the editor edits a local IndexedDB copy
// that syncs through /workouts/sync. Voice writes go straight to the server
// (assistant execute, DELETE for undo) with *server* ids, then the editor
// re-reads the workout, which refreshes the local copy. Pending local edits
// are synced first so the server revision does not fork.

import { useCallback, useEffect, useRef, useState } from 'react';

import client from '@/api/axiosClient.js';
import { syncPendingWorkouts } from '@/offline/workouts.js';
import useOnlineStatus from '@/hooks/useOnlineStatus.js';
import { createContinuousListener, isSpeechSupported } from '@/lib/speech.js';
import { speak, stopSpeaking } from '@/lib/tts.js';
import { createVoiceSession, voicePhrases, voiceText } from '@/lib/voiceSession.js';
import { createWakeLock } from '@/lib/wakeLock.js';

const IDLE_OFF_MS = 10 * 60 * 1000;
const ASSISTANT_TIMEOUT_MS = 30000; // provider timeout is 20 s server-side

// axiosClient drops axios' error code: no HTTP status + network/timeout text
// means the server was not reached.
function markNetwork(err) {
  if (err && err.status == null && /network|timeout|offline/i.test(err.message || '')) {
    err.isNetworkError = true;
  }
  throw err;
}

const syncFirst = () => syncPendingWorkouts().catch(() => {});

const voiceApi = {
  interpret: (payload) =>
    client
      .post('/assistant/interpret', payload, { timeout: ASSISTANT_TIMEOUT_MS })
      .catch(markNetwork),
  execute: async (commands) => {
    await syncFirst();
    return client
      .post('/assistant/execute', { commands }, { timeout: ASSISTANT_TIMEOUT_MS })
      .catch(markNetwork);
  },
  // Undo targets server ids returned by execute, not local editor ids.
  deleteSet: (setId) => client.delete(`/sets/${setId}`).catch(markNetwork),
  deleteWorkoutExercise: (weId) =>
    client.delete(`/workout-exercises/${weId}`).catch(markNetwork),
};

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
    if (activeRef.current || !supported || !online || workoutId == null) return;
    setError(null);
    setState(EMPTY);

    const session = createVoiceSession({
      workoutId,
      locale,
      api: voiceApi,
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
    ready: workoutId != null,
    active,
    listening,
    speaking,
    interim,
    wakeLockHeld,
    phrases: voicePhrases(locale),
    wakeLockSupported: typeof navigator !== 'undefined' && Boolean(navigator.wakeLock),
    error,
    state,
    start,
    stop,
  };
}
