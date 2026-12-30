import { t } from '@/lib/i18n.js';
import { exerciseNameLabel, muscleGroupLabel } from '@/lib/exerciseNames.js';
import { X } from 'lucide-react';
import AppInput from '@/components/ui/AppInput.jsx';
import { useDurationDraft, useKmDraft } from '@/hooks/useMetricDraft.js';
import { trackingOf } from '@/lib/tracking.js';

export default function TemplateExerciseCard({
  field,
  register,
  setValue,
  watch,
  errors,
  onRemove,
  index,
}) {
  const tracking = trackingOf(field);
  const prefix = `exercises.${index}`;
  const target = (name) => [
    watch(`${prefix}.${name}`),
    (value) => setValue(`${prefix}.${name}`, value, { shouldValidate: true }),
  ];
  const durationMin = useDurationDraft(...target('target_duration_seconds_min'));
  const durationMax = useDurationDraft(...target('target_duration_seconds_max'));
  const durationError = errors?.target_duration_seconds_min?.message
    || errors?.target_duration_seconds_max?.message;
  const kmMin = useKmDraft(...target('target_distance_meters_min'));
  const kmMax = useKmDraft(...target('target_distance_meters_max'));

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold leading-tight">{exerciseNameLabel(field.name)}</p>
          {field.muscle_group && (
            <p className="mt-0.5 text-xs uppercase tracking-wide text-muted-foreground">
              {muscleGroupLabel(field.muscle_group)}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onRemove}
          aria-label={t('Remove {name}', { name: exerciseNameLabel(field.name) || t('exercise') })}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <AppInput
        label={t('Target sets')}
        type="number"
        inputMode="numeric"
        min="1"
        error={errors?.target_sets?.message}
        {...register(`${prefix}.target_sets`)}
      />

      {tracking.primary === 'reps' || tracking.secondaries.includes('reps') ? (
        <div className="grid grid-cols-2 gap-2">
          <AppInput
            label={t('Reps min')}
            type="number"
            inputMode="numeric"
            min="1"
            error={errors?.target_reps_min?.message}
            {...register(`${prefix}.target_reps_min`)}
          />
          <AppInput
            label={t('Reps max')}
            type="number"
            inputMode="numeric"
            min="1"
            error={errors?.target_reps_max?.message}
            {...register(`${prefix}.target_reps_max`)}
          />
        </div>
      ) : null}

      {tracking.primary === 'duration' || tracking.secondaries.includes('duration') ? (
        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">{t('Duration min')}</p>
            <div className="flex gap-2">
              <AppInput
                type="number"
                inputMode="numeric"
                min="0"
                placeholder="min"
                value={durationMin.minutes}
                onChange={(e) => durationMin.change('minutes', e.target.value)}
                onBlur={durationMin.settle}
              />
              <AppInput
                type="number"
                inputMode="numeric"
                min="0"
                placeholder="sec"
                value={durationMin.seconds}
                onChange={(e) => durationMin.change('seconds', e.target.value)}
                onBlur={durationMin.settle}
              />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">{t('Duration max')}</p>
            <div className="flex gap-2">
              <AppInput
                type="number"
                inputMode="numeric"
                min="0"
                placeholder="min"
                value={durationMax.minutes}
                onChange={(e) => durationMax.change('minutes', e.target.value)}
                onBlur={durationMax.settle}
              />
              <AppInput
                type="number"
                inputMode="numeric"
                min="0"
                placeholder="sec"
                value={durationMax.seconds}
                onChange={(e) => durationMax.change('seconds', e.target.value)}
                onBlur={durationMax.settle}
              />
            </div>
          </div>
          {durationError && (
            <p role="alert" className="col-span-2 text-sm font-medium text-destructive">{durationError}</p>
          )}
        </div>
      ) : null}

      {tracking.primary === 'distance' || tracking.secondaries.includes('distance') ? (
        <div className="grid grid-cols-2 gap-2">
          <AppInput
            label={t('Distance min (km)')}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            error={errors?.target_distance_meters_min?.message}
            value={kmMin.value}
            onChange={(e) => kmMin.change(e.target.value)}
            onBlur={kmMin.settle}
          />
          <AppInput
            label={t('Distance max (km)')}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            error={errors?.target_distance_meters_max?.message}
            value={kmMax.value}
            onChange={(e) => kmMax.change(e.target.value)}
            onBlur={kmMax.settle}
          />
        </div>
      ) : null}
    </div>
  );
}
