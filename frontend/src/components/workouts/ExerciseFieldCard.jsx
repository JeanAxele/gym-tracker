// ExerciseFieldCard - one Session exercise with recorded Sets + client drafts.

import { t } from '@/lib/i18n.js';
import { muscleGroupLabel } from '@/lib/exerciseNames.js';
import { ArrowDown, ArrowUp, Mic, Plus, Timer, X } from 'lucide-react';
import AppButton from '@/components/ui/AppButton.jsx';
import SetRow from './SetRow.jsx';
import { formatDate } from '@/utils/format.js';
import { formatShortSet } from '@/lib/history.js';
import { formatClock, REST_OPTIONS } from '@/lib/restTimer.js';
import {
  exerciseDisplayName,
  formatPlannedHint,
  isArchivedExercise,
  trackingOf,
} from '@/lib/tracking.js';

export default function ExerciseFieldCard({
  exercise,
  rows,
  plannedHint,
  lastTime,
  onRowChange,
  onRowCommit,
  onRowRemove,
  onRowLeave,
  onRowConfirm,
  onAddRow,
  onRemoveExercise,
  onAskAssistant,
  onMove,
  isFirst,
  isLast,
  onOpenRounds,
  onAdjustWeight,
  rest,
  busy = false,
}) {
  const tracking = trackingOf(exercise);
  const hint = plannedHint || formatPlannedHint({ ...exercise });

  if (onMove) {
    const arrow = (step, Icon, label, disabled) => (
      <button
        type="button"
        onClick={() => onMove(step)}
        disabled={busy || disabled}
        aria-label={t(label, { name: exerciseDisplayName(exercise) })}
        className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-input text-foreground disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon className="h-5 w-5" aria-hidden="true" />
      </button>
    );
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-card px-4 py-2 shadow-sm">
        <p className="min-w-0 flex-1 truncate font-semibold">{exerciseDisplayName(exercise)}</p>
        {arrow(-1, ArrowUp, 'Move {name} up', isFirst)}
        {arrow(1, ArrowDown, 'Move {name} down', isLast)}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words font-semibold leading-tight">
            {exerciseDisplayName(exercise)}
            {isArchivedExercise(exercise) && (
              <span className="ml-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('Archived')}
              </span>
            )}
          </p>
          {exercise?.muscle_group && (
            <p className="mt-0.5 text-xs uppercase tracking-wide text-muted-foreground">
              {muscleGroupLabel(exercise.muscle_group)}
            </p>
          )}
          {hint && (
            <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
          )}
          {lastTime && (
            <p className="mt-1 text-xs text-muted-foreground">
              {t('Last time ({date}): {sets}', { date: formatDate(lastTime.date), sets: lastTime.sets.map(formatShortSet).join(', ') })}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {onAskAssistant ? (
            <button
              type="button"
              onClick={onAskAssistant}
              disabled={busy}
              aria-label={t('Voice command for {name}', { name: exerciseDisplayName(exercise) })}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onRemoveExercise}
            disabled={busy}
            aria-label={t('Remove {name}', { name: exerciseDisplayName(exercise) })}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {rows.map((row, setIndex) => (
          <SetRow
            key={row.clientKey}
            index={setIndex}
            row={row}
            tracking={tracking}
            busy={busy}
            onChange={(patch) => onRowChange(setIndex, patch)}
            onCommit={() => onRowCommit(setIndex)}
            onRemove={() => onRowRemove(setIndex)}
            onLeave={() => onRowLeave?.(setIndex)}
            onConfirm={() => onRowConfirm?.(setIndex)}
            onAdjustWeight={(weight) => onAdjustWeight?.(setIndex, weight)}
            lastSets={lastTime?.sets}
            canRemove={rows.length > 1 || Boolean(row.set_id)}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <AppButton type="button" variant="ghost" size="sm" disabled={busy} onClick={onAddRow}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('Add set')}
        </AppButton>
        {onOpenRounds && tracking.primary === 'duration' && (
          <AppButton type="button" variant="outline" size="sm" disabled={busy} onClick={onOpenRounds}>
            <Timer className="h-4 w-4" aria-hidden="true" />
            {t('Round timer')}
          </AppButton>
        )}
        {rest && !tracking.noWeight && ( // rounds and stretches have their own pauses
          <label className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
            <Timer className="h-4 w-4" aria-hidden="true" />
            <select
              aria-label={t('Rest for {name}', { name: exerciseDisplayName(exercise) })}
              value={rest.own[exercise.id] ?? 'default'}
              onChange={(e) =>
                rest.chooseFor(exercise.id, e.target.value === 'default' ? null : Number(e.target.value))}
              className="h-11 rounded-lg border border-input bg-background px-1.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="default">{t('General')}</option>
              {[...new Set([...REST_OPTIONS, ...Object.values(rest.own)])].sort((a, b) => a - b).map((seconds) => (
                <option key={seconds} value={seconds}>{seconds ? formatClock(seconds) : t('Off')}</option>
              ))}
            </select>
          </label>
        )}
      </div>
    </div>
  );
}
