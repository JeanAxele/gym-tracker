import { t } from '@/lib/i18n.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, AlertCircle, Mic, RotateCw } from 'lucide-react';

import {
  addWorkoutExercise,
  completeWorkout,
  deleteWorkoutExercise,
  getWorkout,
  patchWorkout,
  restoreWorkoutExercise,
  reorderWorkoutExercises,
} from '@/api/workouts.js';
import { QUICK_TIMEOUT } from '@/api/axiosClient.js';
import { localHistory, remoteWorkoutContext, subscribeToSync } from '@/offline/workouts.js';
import { localId } from '@/offline/workoutStore.js';
import { createExercise, getLastWeights, listExercises } from '@/api/exercises.js';
import { saveSet, deleteSet } from '@/api/sets.js';
import useAsync from '@/hooks/useAsync.js';
import { toDateInputValue } from '@/utils/format.js';
import {
  emptyDraftRow,
  exerciseDisplayName,
  hasPrimaryValue,
  lastWeightMap,
  setRowError,
  shouldPersistSet,
  rowsForWorkoutExercise,
  setWritePayload,
  trackingOf,
} from '@/lib/tracking.js';
import PageContainer from '@/components/ui/PageContainer.jsx';
import Modal from '@/components/ui/Modal.jsx';
import { exerciseNameLabel } from '@/lib/exerciseNames.js';
import { loadRoundConfig } from '@/lib/rounds.js';
import { voiceHelp } from '@/lib/voiceHelp.js';
import StatusView from '@/components/ui/StatusView.jsx';
import AppButton from '@/components/ui/AppButton.jsx';
import WorkoutForm from '@/components/workouts/WorkoutForm.jsx';
import SaveAsTemplateDialog from '@/components/workouts/SaveAsTemplateDialog.jsx';
import VoiceAssistantSheet from '@/components/assistant/VoiceAssistantSheet.jsx';
import VoiceWorkoutPanel from '@/components/assistant/VoiceWorkoutPanel.jsx';
import useLocalHistory from '@/hooks/useLocalHistory.js';
import { lastSession, lastWeight } from '@/lib/history.js';
import RestTimerBar from '@/components/workouts/RestTimerBar.jsx';
import useRestTimer from '@/hooks/useRestTimer.js';
import useVoiceWorkout from '@/hooks/useVoiceWorkout.js';
import { preferredLocale } from '@/lib/speech.js';
import { getAssistantLocale } from '@/utils/storage.js';
import {
  createdWorkoutId,
  didFinishSession,
  shouldReloadSession,
} from '@/lib/assistant.js';

function sortExercises(exercises = []) {
  return [...exercises].sort((a, b) => a.order_index - b.order_index);
}

function buildBlocks(workout, weights) {
  return sortExercises(workout.exercises).map((we) => ({
    workout_exercise_id: we.id,
    exercise: we.exercise,
    planned_sets: we.planned_sets,
    planned_reps_min: we.planned_reps_min,
    planned_reps_max: we.planned_reps_max,
    planned_duration_seconds_min: we.planned_duration_seconds_min,
    planned_duration_seconds_max: we.planned_duration_seconds_max,
    planned_distance_meters_min: we.planned_distance_meters_min,
    planned_distance_meters_max: we.planned_distance_meters_max,
    rows: rowsForWorkoutExercise(we, weights[we.exercise.id]),
  }));
}

export default function WorkoutEditorPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const location = useLocation();

  const fetcher = useCallback(() => getWorkout(id), [id]);
  const { data: workout, error, loading, reload, setData } = useAsync(fetcher, [id]);

  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [blocks, setBlocks] = useState([]);
  const [weights, setWeights] = useState({});
  const [serverError, setServerError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [finishWarning, setFinishWarning] = useState(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantContext, setAssistantContext] = useState(null);
  // Server id for voice mode (null while the workout only exists locally / is unsynced).
  const [remoteId, setRemoteId] = useState(null);
  const blocksRef = useRef([]);
  const draftIds = useRef(new Map());
  const pendingWrites = useRef(new Map());
  const lastWrites = useRef(new Map());
  const touchedRows = useRef(new Set());
  const weightsRef = useRef({});
  const adjusted = useRef(new Set()); // exercises whose weight was changed with − and +
  const currentExercise = useRef(null); // the one being done, for the voice
  const [rounds, setRounds] = useState(null); // open round timer
  const roundTimer = useRef(null);
  weightsRef.current = weights;

  // Prefill the last weight used, only in rows the user has not touched yet.
  const suggestWeights = (loaded) => {
    // Chosen with − and + while the answer was coming: keep the user's.
    const map = Object.fromEntries(
      Object.entries(loaded).filter(([exerciseId]) => !adjusted.current.has(Number(exerciseId)))
    );
    setWeights((current) => ({ ...current, ...map }));
    const next = blocksRef.current.map((block) => ({
      ...block,
      rows: block.rows.map((row) => {
        const suggested = map[block.exercise.id];
        if (row.set_id || touchedRows.current.has(row.clientKey) || suggested == null) return row;
        return { ...row, weight_kg: suggested };
      }),
    }));
    blocksRef.current = next;
    setBlocks(next);
  };

  // The server answer when there is one, otherwise what this phone remembers.
  const fetchLastWeights = async (ids) => {
    try {
      return await getLastWeights(ids, workout.id, { timeout: QUICK_TIMEOUT });
    } catch {
      const known = await localHistory().catch(() => []);
      return ids.map((exerciseId) => ({
        exercise_id: exerciseId,
        weight_kg: lastWeight(known, workout, exerciseId),
      }));
    }
  };

  useEffect(() => {
    if (!workout) return undefined;
    setName(workout.name);
    setDate(toDateInputValue(workout.date));
    let cancelled = false;
    if (pendingWrites.current.size === 0) {
      const next = buildBlocks(workout, {});
      blocksRef.current = next;
      setBlocks(next);
    }
    const ids = (workout.exercises || []).map((we) => we.exercise.id);
    fetchLastWeights(ids).then((rows) => {
      if (cancelled) return;
      suggestWeights(lastWeightMap(rows));
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [workout?.id]);

  const isActive = workout?.ended_at == null;
  const blocksReady = Boolean(workout) && blocks.length === (workout.exercises || []).length;
  const voiceRef = useRef(null);
  const rest = useRestTimer(id, () => voiceRef.current?.tell((actions, plan) => actions.restOverText(plan)));
  const history = useLocalHistory();
  const restedRows = useRef(new Set());

  // A set just typed is done when the focus leaves its row. Once per set: fixing a
  // number later, or editing a set recorded earlier, must not restart the rest.
  const handleRowLeave = (workoutExerciseId, setIndex) => {
    const block = blocksRef.current.find((item) => item.workout_exercise_id === workoutExerciseId);
    const row = block?.rows[setIndex];
    if (!isActive || !row || row.clientKey.startsWith('set-') || restedRows.current.has(row.clientKey)) return;
    if (!touchedRows.current.has(row.clientKey) && !row.set_id) return;
    const tracking = trackingOf(block.exercise);
    if (setRowError(row, tracking) || !hasPrimaryValue(row, tracking.primary)) return;
    restedRows.current.add(row.clientKey);
    rest.start(block.exercise.id);
  };

  const countSets = () =>
    blocksRef.current.reduce((total, block) => total + block.rows.filter((row) => row.set_id).length, 0);

  // Re-read the Session and rebuild the blocks (assistant / voice writes).
  // setData alone is not enough: blocks are only built when the id changes.
  const refreshWorkout = useCallback(async () => {
    try {
      const updated = await getWorkout(id, { wait: true });
      setData(updated);
      const ids = (updated.exercises || []).map((we) => we.exercise.id);
      const missing = ids.filter((exerciseId) => !(exerciseId in weightsRef.current));
      let map = weightsRef.current;
      if (missing.length) {
        const extra = await getLastWeights(missing, updated.id).catch(() => []);
        map = { ...map, ...lastWeightMap(extra) };
        setWeights(map);
      }
      const next = buildBlocks(updated, map);
      blocksRef.current = next;
      setBlocks(next);
      return updated;
    } catch {
      reload();
      return null;
    }
  }, [id, reload, setData]);

  useEffect(() => {
    if (!workout) return undefined;
    let cancelled = false;
    const resolve = () =>
      remoteWorkoutContext(id)
        .then((ctx) => !cancelled && setRemoteId(ctx.workoutId > 0 ? ctx.workoutId : null))
        .catch(() => !cancelled && setRemoteId(null));
    resolve();
    const unsubscribe = subscribeToSync(() => resolve());
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [id, workout?.id]);

  // What the voice may do on this page. Local edits, like the buttons: they sync by themselves.
  const findRow = (weId, match) => {
    const block = blocksRef.current.find((item) => item.workout_exercise_id === weId);
    const index = block?.rows.findIndex(match) ?? -1;
    if (index < 0) throw new Error(t('Set no longer exists.'));
    return { block, index, row: block.rows[index] };
  };
  const checked = async (write) => {
    if (!(await write)) throw new Error(t('Could not save the set.'));
  };
  const voicePage = {
    blocks: () => blocksRef.current,
    currentId: () => currentExercise.current,
    workout: () => workout,
    history: () => history,
    rest: () => ({
      ...rest,
      length: rest.lengthFor(
        blocksRef.current.find((block) => block.workout_exercise_id === currentExercise.current)?.exercise.id
      ),
    }),
    rounds: () => roundTimer.current,
    roundConfig: (block, config) => ({ ...loadRoundConfig(block.exercise.muscle_group), ...config }),
    startRounds: (block, config) => {
      currentExercise.current = block.workout_exercise_id;
      setRounds({ id: block.workout_exercise_id, config, key: Date.now() });
    },
    stopRounds: () => setRounds(null),
    catalog: listExercises,
    createExercise: (exerciseName, tracking) =>
      createExercise({ name: exerciseName, primary_tracking_type: tracking }),
    addExercise: async (exercise) => {
      const created = await addWorkoutExercise(id, exercise);
      const [block] = buildBlocks({ exercises: [created] }, weightsRef.current);
      blocksRef.current = [...blocksRef.current, block];
      setBlocks(blocksRef.current);
      return block;
    },
    changeSet: (weId, setId, patch) => {
      const { index } = findRow(weId, (row) => row.set_id === setId);
      return checked(handleRowChange(weId, index, patch));
    },
    recordRow: async (weId, clientKey) => {
      const { index, row: draft } = findRow(weId, (row) => row.clientKey === clientKey);
      touchedRows.current.add(clientKey);
      await checked(handleRowCommit(weId, index));
      const setId = draftIds.current.get(clientKey);
      handleRowLeave(weId, index); // starts the rest
      return async () => {
        const found = findRow(weId, (row) => row.set_id === setId);
        await handleRowRemove(weId, found.index);
        // Planned again, in the same place.
        replaceBlock(weId, (block) => {
          const rows = block.rows.filter((row) => row.set_id || hasPrimaryValue(row, trackingOf(block.exercise).primary));
          rows.splice(found.index, 0, { ...draft, clientKey: `again-${setId}-${Date.now()}` });
          return { ...block, rows };
        });
      };
    },
    removeSet: async (weId, setId) => {
      const { index, row } = findRow(weId, (item) => item.set_id === setId);
      await handleRowRemove(weId, index);
      return () => {
        handleAddRow(weId);
        const { block } = findRow(weId, () => true);
        const { reps, weight_kg, duration_seconds, distance_meters } = row;
        return checked(handleRowChange(weId, block.rows.length - 1, { reps, weight_kg, duration_seconds, distance_meters }));
      };
    },
    removeExercise: async (weId) => {
      const removed = (await getWorkout(id)).exercises.find((item) => item.id === weId);
      await handleRemoveExercise(weId);
      return async () => {
        const restored = await restoreWorkoutExercise(id, removed);
        currentExercise.current = restored.id;
        await refreshWorkout();
      };
    },
    moveExercise: async (weId, to) => {
      const from = blocksRef.current.findIndex((block) => block.workout_exercise_id === weId);
      if (from !== to) await handleMoveExercise(weId, to - from);
    },
  };

  const voiceLocale = preferredLocale(
    getAssistantLocale(),
    typeof navigator !== 'undefined' ? navigator.language : 'it-IT'
  );
  const voice = useVoiceWorkout({
    workoutId: remoteId,
    page: voicePage,
    locale: voiceLocale,
    getExerciseNames: () =>
      blocksRef.current
        .flatMap(({ exercise }) => [exercise?.name, exerciseNameLabel(exercise?.name, 'it')])
        .filter(Boolean),
    onWorkoutChanged: async () => {
      const before = countSets();
      const known = new Map(blocksRef.current.map((block) =>
        [block.workout_exercise_id, block.rows.filter((row) => row.set_id).length]));
      await refreshWorkout();
      const changed = blocksRef.current.findLast((block) =>
        block.rows.filter((row) => row.set_id).length > (known.get(block.workout_exercise_id) ?? -1));
      if (changed) currentExercise.current = changed.workout_exercise_id;
      if (countSets() > before) rest.start(changed?.exercise.id); // "fine serie"
    },
    onFinished: async () => {
      rest.stop();
      await refreshWorkout();
      navigate(`/workouts/${id}`, { replace: true });
    },
  });

  voiceRef.current = voice;

  // Started by voice from the Home: keep listening here. Once, not after a reload.
  useEffect(() => {
    if (!location.state?.voice || !voice.ready || !blocksReady) return;
    voice.start({ greeted: true });
    navigate('.', { replace: true, state: null });
  }, [location.state, voice.ready, blocksReady]);

  const replaceBlock = (workoutExerciseId, updater) => {
    const next = blocksRef.current.map((block) =>
      block.workout_exercise_id === workoutExerciseId ? updater(block) : block
    );
    blocksRef.current = next;
    setBlocks(next);
  };

  const handleMetaBlur = async () => {
    if (!workout) return false;
    const trimmed = name.trim();
    if (!trimmed) {
      setServerError(t('Workout name is required'));
      return false;
    }
    if (!date) {
      setServerError(t('Date is required'));
      return false;
    }
    setServerError(null);
    if (trimmed === workout.name && date === toDateInputValue(workout.date)) return true;
    try {
      await patchWorkout(id, { name: trimmed, date });
      // Keep the baseline current, or changing back to the first value looks like no change.
      setData((current) => ({ ...current, name: trimmed, date }));
      return true;
    } catch (err) {
      setServerError(err?.message || t('Could not save name or date.'));
      return false;
    }
  };

  // Save the name shortly after typing stops: on a phone the app is often closed or
  // locked without the field ever losing focus.
  useEffect(() => {
    if (!workout || !name.trim() || name.trim() === workout.name) return undefined;
    const timer = window.setTimeout(() => void handleMetaBlur(), 600);
    return () => window.clearTimeout(timer);
  }, [name]);

  const handleAddExercise = async (exercise) => {
    setBusy(true);
    setServerError(null);
    try {
      const created = await addWorkoutExercise(id, exercise);
      const next = [...blocksRef.current, ...buildBlocks({ exercises: [created] }, weights)];
      currentExercise.current = created.id; // "10 a 60" by voice goes here
      blocksRef.current = next;
      setBlocks(next);
      void fetchLastWeights([exercise.id])
        .then((rows) => suggestWeights(lastWeightMap(rows)))
        .catch(() => {});
    } catch (err) {
      setServerError(err?.message || t('Could not add the exercise.'));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveExercise = async (workoutExerciseId) => {
    setBusy(true);
    setServerError(null);
    try {
      await deleteWorkoutExercise(id, workoutExerciseId);
      const next = blocksRef.current.filter((block) => block.workout_exercise_id !== workoutExerciseId);
      blocksRef.current = next;
      setBlocks(next);
    } catch (err) {
      setServerError(err?.message || t('Could not remove the exercise.'));
    } finally {
      setBusy(false);
    }
  };

  const handleMoveExercise = async (workoutExerciseId, step) => {
    const previous = blocksRef.current;
    const from = previous.findIndex((block) => block.workout_exercise_id === workoutExerciseId);
    const to = from + step;
    if (from < 0 || to < 0 || to >= previous.length) return;
    const next = [...previous];
    next.splice(to, 0, ...next.splice(from, 1));
    blocksRef.current = next;
    setBlocks(next);
    setServerError(null);
    try {
      await reorderWorkoutExercises(id, next.map((block) => block.workout_exercise_id));
    } catch (err) {
      setServerError(err?.message || t('Could not change the order.'));
    }
  };

  // Round timer: fill the first free row, or add one. The timer has its own pauses.
  const handleRound = (workoutExerciseId, seconds) => {
    const free = () => blocksRef.current
      .find((block) => block.workout_exercise_id === workoutExerciseId)
      ?.rows.findIndex((row) => !row.set_id && !touchedRows.current.has(row.clientKey)) ?? -1;
    if (free() < 0) handleAddRow(workoutExerciseId);
    const index = free();
    if (index < 0) return; // the exercise was removed meanwhile
    const block = blocksRef.current.find((item) => item.workout_exercise_id === workoutExerciseId);
    restedRows.current.add(block.rows[index].clientKey);
    voice.keepAwake();
    void handleRowChange(workoutExerciseId, index, { duration_seconds: seconds });
  };

  const handleRowChange = (workoutExerciseId, setIndex, patch) => {
    replaceBlock(workoutExerciseId, (block) => ({
      ...block,
      rows: block.rows.map((row, index) => {
        if (index !== setIndex) return row;
        touchedRows.current.add(row.clientKey);
        return { ...row, ...patch };
      }),
    }));
    return handleRowCommit(workoutExerciseId, setIndex);
  };

  // − and + on the weight. A set already done is corrected; one still to do is only
  // prepared (never logged), and the next ones follow it.
  const handleAdjustWeight = (workoutExerciseId, setIndex, weight_kg) => {
    const block = blocksRef.current.find((item) => item.workout_exercise_id === workoutExerciseId);
    const row = block?.rows[setIndex];
    if (!row) return;
    if (row.set_id || touchedRows.current.has(row.clientKey)) {
      void handleRowChange(workoutExerciseId, setIndex, { weight_kg });
      return;
    }
    adjusted.current.add(block.exercise.id);
    setWeights((current) => ({ ...current, [block.exercise.id]: weight_kg }));
    replaceBlock(workoutExerciseId, (current) => ({
      ...current,
      rows: current.rows.map((item, index) =>
        index < setIndex || item.set_id || touchedRows.current.has(item.clientKey) ? item : { ...item, weight_kg }),
    }));
  };

  const handleRowCommit = (workoutExerciseId, setIndex) => {
    const block = blocksRef.current.find((item) => item.workout_exercise_id === workoutExerciseId);
    const row = block?.rows[setIndex];
    if (!row) return Promise.resolve(true);
    const tracking = trackingOf(block.exercise);
    if (setRowError(row, tracking)) return Promise.resolve(false); // shown in the row
    if (!shouldPersistSet(row, tracking)) return Promise.resolve(true);
    // A planned set is prefilled: leaving its field without a change is not doing it.
    if (!row.set_id && !touchedRows.current.has(row.clientKey)) return Promise.resolve(true);

    const key = row.clientKey;
    const recorded = Boolean(row.set_id ?? draftIds.current.get(key));
    if (!recorded) currentExercise.current = workoutExerciseId;
    const primaryOk = hasPrimaryValue(row, tracking.primary);
    const payload = primaryOk
      ? setWritePayload(row, tracking, { recorded })
      : { weight_kg: Number(row.weight_kg) };
    const signature = JSON.stringify(payload);
    if (lastWrites.current.get(key) === signature) return pendingWrites.current.get(key) ?? Promise.resolve(true);
    lastWrites.current.set(key, signature);
    const setId = row.set_id ?? draftIds.current.get(key) ?? localId();
    draftIds.current.set(key, setId);
    const previous = pendingWrites.current.get(key) ?? Promise.resolve();
    const write = previous.then(async () => {
      try {
        await saveSet(id, workoutExerciseId, setId, payload);
        replaceBlock(workoutExerciseId, (current) => ({
          ...current,
          rows: current.rows.map((item) => item.clientKey === key ? { ...item, set_id: setId } : item),
        }));
        setServerError(null);
        return true;
      } catch (error) {
        if (lastWrites.current.get(key) === signature) lastWrites.current.delete(key);
        setServerError(error.message || t('Could not save the set.'));
        return false;
      }
    });
    pendingWrites.current.set(key, write);
    void write.then((success) => {
      if (success && pendingWrites.current.get(key) === write) pendingWrites.current.delete(key);
    });
    return write;
  };

  const handleRowConfirm = (workoutExerciseId, setIndex) => {
    const block = blocksRef.current.find((item) => item.workout_exercise_id === workoutExerciseId);
    const row = block?.rows[setIndex];
    if (!row) return;
    touchedRows.current.add(row.clientKey);
    void handleRowCommit(workoutExerciseId, setIndex);
    handleRowLeave(workoutExerciseId, setIndex); // starts the rest
  };

  const handleRowRemove = async (workoutExerciseId, setIndex) => {
    const block = blocksRef.current.find(
      (item) => item.workout_exercise_id === workoutExerciseId
    );
    if (!block) return;
    const row = block.rows[setIndex];
    if (!row) return;
    await pendingWrites.current.get(row.clientKey);
    const setId = row.set_id ?? draftIds.current.get(row.clientKey);
    const stored = blocksRef.current.find((item) => item.workout_exercise_id === workoutExerciseId)
      ?.rows.find((item) => item.clientKey === row.clientKey)?.set_id;
    pendingWrites.current.delete(row.clientKey);
    draftIds.current.delete(row.clientKey);
    lastWrites.current.delete(row.clientKey);
    touchedRows.current.delete(row.clientKey);

    if (!stored) {
      replaceBlock(workoutExerciseId, (current) => ({
        ...current,
        rows:
          current.rows.length === 1
            ? [emptyDraftRow(current.exercise, current, weights[current.exercise.id])]
            : current.rows.filter((_, index) => index !== setIndex),
      }));
      return;
    }

    setBusy(true);
    setServerError(null);
    try {
      await deleteSet(id, workoutExerciseId, setId);
      replaceBlock(workoutExerciseId, (current) => {
        const next = current.rows.filter((_, index) => index !== setIndex);
        return {
          ...current,
          rows:
            next.length === 0
              ? [emptyDraftRow(current.exercise, current, weights[current.exercise.id])]
              : next,
        };
      });
    } catch (err) {
      setServerError(err?.message || t('Could not delete the set.'));
    } finally {
      setBusy(false);
    }
  };

  const handleAddRow = (workoutExerciseId) => {
    replaceBlock(workoutExerciseId, (block) => ({
      ...block,
      rows: [
        ...block.rows,
        // Same load as the set before, which may differ from the last workout.
        emptyDraftRow(block.exercise, {}, block.rows.at(-1)?.weight_kg || weights[block.exercise.id]),
      ],
    }));
  };

  const handleFinish = async ({ confirmed = false } = {}) => {
    const invalid = blocksRef.current.find((block) =>
      block.rows.some((row) => setRowError(row, trackingOf(block.exercise)))
    );
    if (invalid) {
      setServerError(
        t('Fix the highlighted set of {name} before finishing.', { name: exerciseDisplayName(invalid.exercise) })
      );
      return;
    }
    if (!(await Promise.all(pendingWrites.current.values())).every(Boolean)) return;
    const metaOk = await handleMetaBlur();
    if (!metaOk) return;
    if (!confirmed) {
      const rows = blocksRef.current.flatMap((block) =>
        block.rows.map((row) => ({ row, primary: trackingOf(block.exercise).primary }))
      );
      const missing = rows.filter(({ row, primary }) => !row.set_id && hasPrimaryValue(row, primary)).length;
      if (missing || !rows.some(({ row }) => row.set_id)) {
        setFinishWarning(
          missing === 0 ? t('You have not logged any sets.')
            : missing === 1 ? t('1 planned set has no check mark and will not be saved.')
              : t('{n} planned sets have no check mark and will not be saved.', { n: missing })
        );
        return;
      }
    }
    setFinishWarning(null);
    setBusy(true);
    setServerError(null);
    try {
      const updated = await completeWorkout(id);
      rest.stop();
      setData(updated);
      navigate(`/workouts/${id}`, { replace: true });
    } catch (err) {
      setServerError(err?.message || t('Could not finish the workout.'));
      setBusy(false);
    }
  };

  const openAssistant = async (workoutExerciseId = null) => {
    try {
      if (!navigator.onLine) throw new Error(t('The voice assistant requires a connection.'));
      const context = await remoteWorkoutContext(id, workoutExerciseId);
      setAssistantContext(context);
      setAssistantOpen(true);
    } catch (error) {
      setServerError(error.message);
    }
  };

  const handleAssistantExecuted = async (executeResult) => {
    const created = createdWorkoutId(executeResult);
    if (created && String(created) !== String(assistantContext?.workoutId)) {
      navigate(`/workouts/${created}/edit`, { replace: true });
      return;
    }
    if (didFinishSession(executeResult)) {
      const updated = await refreshWorkout();
      if (updated?.ended_at) {
        navigate(`/workouts/${id}`, { replace: true });
      }
      return;
    }
    if (shouldReloadSession(executeResult)) {
      await refreshWorkout();
    }
  };

  const selectedLabel = useMemo(
    () => (isActive ? t('Active session') : t('Completed session')),
    [isActive]
  );

  return (
    <PageContainer className="flex flex-col gap-6">
      <header className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => navigate(`/workouts/${id}`)}
          aria-label={t('Back')}
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight">{t('Edit workout')}</h1>
          <p className="text-xs text-muted-foreground">{selectedLabel}</p>
        </div>
        <button
          type="button"
          onClick={() => openAssistant(null)}
          disabled={!voice.online}
          aria-label={t('Voice assistant')}
          title={voice.online ? t('Voice assistant') : t('Voice assistant needs a connection')}
          className="inline-flex disabled:pointer-events-none disabled:opacity-40 h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Mic className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      {loading ? (
        <StatusView
          icon={Loader2}
          spinIcon
          title={t('Loading workout…')}
          description={t('Fetching the session details.')}
        />
      ) : error ? (
        <StatusView
          icon={AlertCircle}
          tone="destructive"
          title={t("Couldn't load workout")}
          description={error}
        >
          <AppButton variant="outline" onClick={reload}>
            <RotateCw className="h-4 w-4" aria-hidden="true" />
            {t('Try again')}
          </AppButton>
        </StatusView>
      ) : (
        <>
          {isActive ? <VoiceWorkoutPanel voice={voice} phrases={voiceHelp(voiceLocale)} /> : null}
          <WorkoutForm
            name={name}
            date={date}
            onNameChange={setName}
            onDateChange={setDate}
            onMetaBlur={handleMetaBlur}
            exercises={blocks}
            onAddExercise={handleAddExercise}
            onRemoveExercise={handleRemoveExercise}
            onRowChange={handleRowChange}
            onRowCommit={handleRowCommit}
            onRowRemove={handleRowRemove}
            onRowLeave={handleRowLeave}
            onRowConfirm={handleRowConfirm}
            onAdjustWeight={handleAdjustWeight}
            lastTime={(exerciseId) => (workout ? lastSession(history, workout, exerciseId) : null)}
            rest={rest}
            onAddRow={handleAddRow}
            onAskAssistant={voice.online ? openAssistant : undefined}
            onFinish={() => handleFinish()}
            onMoveExercise={handleMoveExercise}
            onRound={handleRound}
            rounds={rounds}
            onRoundsChange={setRounds}
            roundsProps={{
              control: roundTimer,
              voiceHint: voice.active ? voice.phrases.rounds : null,
              onOver: () => {
                if (!voice.active) return;
                voice.tell((actions) => actions.roundsOverText());
                setRounds(null); // nobody is there to tap Close
              },
            }}
            onSaveAsTemplate={() => setSaveOpen(true)}
            isActive={isActive}
            busy={busy}
            serverError={serverError}
          />
          {isActive && <RestTimerBar rest={rest} />}
          <Modal open={Boolean(finishWarning)} title={t('Finish the workout?')} onClose={() => setFinishWarning(null)}>
            <div className="flex flex-col gap-3 p-4">
              <p className="text-sm">{finishWarning}</p>
              <AppButton type="button" block size="lg" onClick={() => setFinishWarning(null)}>
                {t('Back to the workout')}
              </AppButton>
              <AppButton type="button" block variant="outline" onClick={() => handleFinish({ confirmed: true })}>
                {t('Finish anyway')}
              </AppButton>
            </div>
          </Modal>
          <SaveAsTemplateDialog
            open={saveOpen}
            workoutId={id}
            workoutName={name}
            onClose={() => setSaveOpen(false)}
            onSaved={(template) => navigate(`/templates/${template.id}`)}
          />
          <VoiceAssistantSheet
            open={assistantOpen}
            onClose={() => setAssistantOpen(false)}
            workoutId={assistantContext?.workoutId}
            focusWorkoutExerciseId={assistantContext?.exerciseId}
            onExecuted={handleAssistantExecuted}
          />
        </>
      )}
    </PageContainer>
  );
}
