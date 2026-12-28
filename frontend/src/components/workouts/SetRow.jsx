// SetRow - tracking-aware inline editor for one Set or client draft.
// Drafts have no set_id and are not persisted until the primary metric is set.

import { t } from '@/lib/i18n.js';
import { Check, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils.js';
import { useDurationDraft, useKmDraft } from '@/hooks/useMetricDraft.js';
import { hasPrimaryValue, setRowError, showsField } from '@/lib/tracking.js';

const fieldClass =
          'h-11 w-full min-w-[3.25rem] rounded-lg border bg-background px-2 text-center text-base text-foreground ' +
  'transition-colors placeholder:text-muted-foreground ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background';

function NumberField({
  label,
  value,
  onChange,
  onCommit,
  min,
  step = '1',
  inputMode = 'numeric',
  placeholder,
  className,
}) {
  return (
    <input
      type="number"
      inputMode={inputMode}
      min={min}
      step={step}
      placeholder={placeholder || label}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onCommit}
      className={cn(fieldClass, 'flex-1', className)}
    />
  );
}

export default function SetRow({
  index,
  row,
  tracking,
  onChange,
  onCommit,
  onRemove,
  onLeave,
  onConfirm,
  canRemove = true,
  busy = false,
}) {
  const duration = useDurationDraft(row.duration_seconds, (duration_seconds) =>
    onChange({ duration_seconds })
  );
  const km = useKmDraft(row.distance_meters, (distance_meters) => onChange({ distance_meters }));
  const error = setRowError(row, tracking);
  const recorded = Boolean(row.set_id);

  return (
    <div
      className="flex flex-col gap-1"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) onLeave?.();
      }}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <button
          type="button"
          aria-label={t('Set {n} done', { n: index + 1 })}
          aria-pressed={recorded}
          disabled={!recorded && (Boolean(error) || !hasPrimaryValue(row, tracking.primary))}
          onClick={() => !recorded && onConfirm?.()}
          className={cn(
            'inline-flex h-11 w-9 shrink-0 items-center justify-center rounded-lg border text-sm font-semibold transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            recorded
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-input text-foreground disabled:border-transparent disabled:text-muted-foreground'
          )}
        >
          {recorded ? <Check className="h-4 w-4" aria-hidden="true" /> : index + 1}
        </button>

        {showsField(tracking, 'reps') && (
          <NumberField
            label={t('Set {n} reps', { n: index + 1 })}
            value={row.reps}
            min="1"
            placeholder={t('Reps')}
            onChange={(reps) => onChange({ reps })}
            onCommit={onCommit}
          />
        )}

        {showsField(tracking, 'duration') && (
          <div className="flex min-w-[9rem] flex-1 items-center gap-1">
            <NumberField
              label={t('Set {n} minutes', { n: index + 1 })}
              value={duration.minutes}
              min="0"
              placeholder="min"
              onChange={(minutes) => duration.change('minutes', minutes)}
              onCommit={() => {
                duration.settle();
                onCommit();
              }}
            />
            <NumberField
              label={t('Set {n} seconds', { n: index + 1 })}
              value={duration.seconds}
              min="0"
              placeholder="sec"
              onChange={(seconds) => duration.change('seconds', seconds)}
              onCommit={() => {
                duration.settle();
                onCommit();
              }}
            />
          </div>
        )}

        {showsField(tracking, 'distance') && (
          <NumberField
            label={t('Set {n} distance (km)', { n: index + 1 })}
            value={km.value}
            min="0"
            step="0.01"
            inputMode="decimal"
            placeholder="km"
            onChange={km.change}
            onCommit={() => {
              km.settle();
              onCommit();
            }}
          />
        )}

        {showsField(tracking, 'weight_kg') && <NumberField
          label={t('Set {n} weight (kg)', { n: index + 1 })}
          value={row.weight_kg}
          min="0"
          step="0.5"
          inputMode="decimal"
          placeholder="kg"
          onChange={(weight_kg) => onChange({ weight_kg })}
          onCommit={onCommit}
        />}

        <button
          type="button"
          onClick={onRemove}
          disabled={!canRemove || busy}
          aria-label={t('Remove set {n}', { n: index + 1 })}
          className="inline-flex h-11 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-destructive disabled:pointer-events-none disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {error && (
        <p role="alert" className="pl-7 text-xs font-medium text-destructive">
          {error} {t('Not saved.')}
        </p>
      )}
    </div>
  );
}
