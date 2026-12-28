// Live Session editor. Draft set rows stay client-side until the primary
// metric is recorded via granular Set APIs.

import { t } from '@/lib/i18n.js';
import { useState } from 'react';
import { AlertCircle, ArrowUpDown, Check, Dumbbell, Plus } from 'lucide-react';

import AppInput from '@/components/ui/AppInput.jsx';
import AppButton from '@/components/ui/AppButton.jsx';
import ExerciseFieldCard from './ExerciseFieldCard.jsx';
import ExercisePicker from './ExercisePicker.jsx';
import RoundTimer from './RoundTimer.jsx';
import { formatPlannedHint } from '@/lib/tracking.js';
import { formatClock, REST_OPTIONS } from '@/lib/restTimer.js';

const NAME_SUGGESTIONS = [
  t('Chest Day'),
  t('Leg Day'),
  t('Back Day'),
  t('Arms Day'),
  t('Shoulders Day'),
  t('Biceps and Triceps Day'),
  t('Calf Day'),
  t('Powerlifting Day'),
  t('Abs'),
  'Stretching',
];

export default function WorkoutForm({
  name,
  date,
  onNameChange,
  onDateChange,
  onMetaBlur,
  exercises = [],
  onAddExercise,
  onRemoveExercise,
  onRowChange,
  onRowCommit,
  onRowRemove,
  onRowLeave,
  onRowConfirm,
  onAdjustWeight,
  rest,
  lastTime,
  onAddRow,
  onAskAssistant,
  onFinish,
  onSaveAsTemplate,
  onMoveExercise,
  onRound,
  rounds, // { id, config?, key } of the exercise with the round timer open
  onRoundsChange,
  roundsProps,
  isActive,
  busy = false,
  serverError,
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [reordering, setReordering] = useState(false);
  const roundsFor = rounds && exercises.find((block) => block.workout_exercise_id === rounds.id);
  const canReorder = exercises.length > 1;
  const [showNameSuggestions, setShowNameSuggestions] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      {serverError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}

      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <AppInput
            label={t('Workout name')}
            placeholder={t('e.g. Push Day')}
            maxLength={120}
            autoComplete="off"
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            onFocus={() => setShowNameSuggestions(true)}
            onBlur={(e) => {
              setShowNameSuggestions(false);
              onMetaBlur?.(e);
            }}
          />

          {showNameSuggestions && (
            <div
              role="listbox"
              aria-label={t('Workout name suggestions')}
              className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {NAME_SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onNameChange(suggestion)}
                  className="shrink-0 whitespace-nowrap rounded-full border border-input bg-secondary px-3.5 py-2 text-sm font-medium text-secondary-foreground transition-colors hover:bg-accent active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
        </div>

        <AppInput
          label={t('Date')}
          type="date"
          value={date}
          onChange={(e) => onDateChange(e.target.value)}
          onBlur={onMetaBlur}
        />
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            {t('Exercises')}
          </h2>
          {canReorder ? (
            <AppButton
              type="button"
              variant="ghost"
              size="sm"
              aria-pressed={reordering}
              onClick={() => setReordering((value) => !value)}
            >
              <ArrowUpDown className="h-4 w-4" aria-hidden="true" />
              {reordering ? t('Done') : t('Reorder')}
            </AppButton>
          ) : (
            <span className="text-xs text-muted-foreground">{exercises.length}</span>
          )}
        </div>

        {isActive && rest && (
          <label className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
            {t('Rest timer after each set')}
            <select
              value={rest.length}
              onChange={(e) => rest.choose(Number(e.target.value))}
              className="h-11 rounded-lg border border-input bg-background px-2 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {[...new Set([...REST_OPTIONS, rest.length])].sort((a, b) => a - b).map((seconds) => (
                <option key={seconds} value={seconds}>
                  {seconds ? formatClock(seconds) : t('Off')}
                </option>
              ))}
            </select>
          </label>
        )}

        {exercises.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-card/50 px-6 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Dumbbell className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="text-sm text-muted-foreground">
              {t('Add your first exercise. A set is saved when it shows the check mark.')}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {exercises.map((block, index) => (
              <ExerciseFieldCard
                key={block.workout_exercise_id}
                exercise={block.exercise}
                rows={block.rows}
                plannedHint={formatPlannedHint(block)}
                lastTime={lastTime?.(block.exercise.id)}
                busy={busy}
                onMove={
                  reordering && canReorder
                    ? (step) => onMoveExercise(block.workout_exercise_id, step)
                    : undefined
                }
                isFirst={index === 0}
                isLast={index === exercises.length - 1}
                onOpenRounds={isActive ? () => onRoundsChange({ id: block.workout_exercise_id, key: 'manual' }) : undefined}
                onAskAssistant={
                  onAskAssistant
                    ? () => onAskAssistant(block.workout_exercise_id)
                    : undefined
                }
                onRowChange={(setIndex, patch) =>
                  onRowChange(block.workout_exercise_id, setIndex, patch)
                }
                onRowCommit={(setIndex) =>
                  onRowCommit(block.workout_exercise_id, setIndex)
                }
                onRowRemove={(setIndex) =>
                  onRowRemove(block.workout_exercise_id, setIndex)
                }
                onRowLeave={(setIndex) =>
                  onRowLeave?.(block.workout_exercise_id, setIndex)
                }
                onRowConfirm={(setIndex) =>
                  onRowConfirm?.(block.workout_exercise_id, setIndex)
                }
                onAdjustWeight={(setIndex, weight) =>
                  onAdjustWeight(block.workout_exercise_id, setIndex, weight)
                }
                rest={isActive ? rest : undefined}
                onAddRow={() => onAddRow(block.workout_exercise_id)}
                onRemoveExercise={() => onRemoveExercise(block.workout_exercise_id)}
              />
            ))}
          </div>
        )}

        <AppButton
          type="button"
          variant="outline"
          block
          disabled={busy}
          onClick={() => setPickerOpen(true)}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('Add exercise')}
        </AppButton>
      </section>

      <div className="flex flex-col gap-3 pt-2">
        {isActive && (
          <AppButton type="button" block size="lg" disabled={busy} onClick={onFinish}>
            <Check className="h-4 w-4" aria-hidden="true" />
            {t('Finish Workout')}
          </AppButton>
        )}
        <AppButton
          type="button"
          variant="outline"
          block
          disabled={busy}
          onClick={onSaveAsTemplate}
        >
          {t('Save as My Template')}
        </AppButton>
      </div>

      {roundsFor && (
        <RoundTimer
          key={rounds.key}
          autoStart={rounds.config}
          {...roundsProps}
          exercise={roundsFor.exercise}
          onRound={(seconds) => onRound(roundsFor.workout_exercise_id, seconds)}
          onClose={() => onRoundsChange(null)}
        />
      )}

      {pickerOpen && (
        <ExercisePicker
          onPick={onAddExercise}
          onClose={() => setPickerOpen(false)}
          selectedIds={exercises.map((block) => Number(block.exercise.id))}
        />
      )}
    </div>
  );
}
