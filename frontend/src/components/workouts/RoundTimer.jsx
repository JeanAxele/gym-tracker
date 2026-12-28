// Round timer: choose rounds, work and pause, then a full-screen countdown readable
// from a distance. Every completed round is saved as a set.

import { t } from '@/lib/i18n.js';
import { useEffect, useRef, useState } from 'react';
import { Pause, Play, SkipForward, X } from 'lucide-react';
import Modal from '@/components/ui/Modal.jsx';
import AppButton from '@/components/ui/AppButton.jsx';
import useRoundTimer from '@/hooks/useRoundTimer.js';
import { formatClock } from '@/lib/restTimer.js';
import {
  loadRoundConfig, PAUSE_OPTIONS, ROUND_OPTIONS, saveRoundConfig, WORK_OPTIONS,
} from '@/lib/rounds.js';
import { exerciseDisplayName } from '@/lib/tracking.js';
import { cn } from '@/lib/utils.js';

const FIELDS = [
  ['rounds', t('Rounds'), ROUND_OPTIONS, String],
  ['work', t('Round length'), WORK_OPTIONS, formatClock],
  ['pause', t('Rest between rounds'), PAUSE_OPTIONS, (seconds) => (seconds ? formatClock(seconds) : t('None'))],
];

// Voice mode starts it with `autoStart` (a config) and drives it through `control`.
export default function RoundTimer({ exercise, onRound, onClose, onOver, autoStart, control, voiceHint }) {
  const group = exercise?.muscle_group;
  const [config, setConfig] = useState(() => loadRoundConfig(group));
  const timer = useRoundTimer(onRound);
  const name = exerciseDisplayName(exercise);
  const over = useRef(onOver);
  over.current = onOver;

  useEffect(() => {
    if (autoStart) timer.start(autoStart);
  }, []);
  useEffect(() => {
    if (timer.over) over.current?.();
  }, [timer.over]);
  useEffect(() => {
    if (!control) return undefined;
    control.current = timer.active ? timer : null;
    return () => { control.current = null; };
  });

  if (!timer.active && autoStart) return null; // starts right after the first paint

  if (!timer.active) {
    return (
      <Modal open title={t('Round timer: {name}', { name })} onClose={onClose}>
        <div className="flex flex-col gap-4 p-4">
          {FIELDS.map(([key, label, options, format]) => (
            <label key={key} className="flex items-center justify-between gap-3 text-sm font-medium">
              {label}
              <select
                aria-label={label}
                value={config[key]}
                onChange={(e) => setConfig({ ...config, [key]: Number(e.target.value) })}
                className="h-12 min-w-28 rounded-lg border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {options.map((option) => (
                  <option key={option} value={option}>{format(option)}</option>
                ))}
              </select>
            </label>
          ))}
          <p className="text-sm text-muted-foreground">
            {t('Starts after 10 seconds. Every finished round is saved as a set.')}
          </p>
          <AppButton
            type="button"
            block
            size="lg"
            onClick={() => {
              saveRoundConfig(group, config);
              timer.start(config);
            }}
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            {t('Start|timer')}
          </AppButton>
        </div>
      </Modal>
    );
  }

  const working = timer.phase?.kind === 'work';
  const title = timer.over
    ? t('Done!')
    : working ? t('Round {n} of {total}', { n: timer.phase.round, total: timer.rounds })
      : timer.phase.kind === 'pause' ? t('Rest|round') : t('Get ready');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Round timer running')}
      className={cn(
        'fixed inset-0 z-50 flex flex-col items-center justify-between px-6 py-8 pb-safe pt-safe',
        working ? 'bg-primary text-primary-foreground' : 'bg-background text-foreground'
      )}
    >
      <p className="max-w-full truncate pt-4 text-lg font-semibold">{name}</p>
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="text-3xl font-bold">{title}</p>
        {timer.over ? (
          <p className="text-lg">{t('Your rounds are saved as sets.')}</p>
        ) : (
          <>
            <p role="timer" aria-label={t('Round time')} className="text-[6.5rem] font-extrabold leading-none tabular-nums">
              {formatClock(timer.left)}
            </p>
            {timer.phase.kind === 'pause' && (
              <p className="text-lg">{t('Next: round {n} of {total}', { n: timer.phase.round, total: timer.rounds })}</p>
            )}
            {timer.paused && <p className="text-lg font-semibold">{t('Paused')}</p>}
            {voiceHint && <p className="text-sm opacity-80">{t('By voice: {phrases}', { phrases: voiceHint })}</p>}
          </>
        )}
      </div>
      <div className="flex w-full max-w-md flex-col gap-3 pb-4">
        {!timer.over && (
          <div className="flex gap-3">
            <AppButton type="button" variant="secondary" size="lg" className="min-w-0 flex-1 px-2" onClick={timer.toggle}>
              {timer.paused ? <Play className="h-5 w-5" aria-hidden="true" /> : <Pause className="h-5 w-5" aria-hidden="true" />}
              {timer.paused ? t('Resume') : t('Pause')}
            </AppButton>
            <AppButton type="button" variant="secondary" size="lg" className="min-w-0 flex-1 px-2" onClick={timer.next}>
              <SkipForward className="h-5 w-5" aria-hidden="true" />
              {working ? t('Round done') : t('Skip')}
            </AppButton>
          </div>
        )}
        <AppButton type="button" variant="secondary" size="lg" block onClick={onClose}>
          <X className="h-5 w-5" aria-hidden="true" />
          {timer.over ? t('Close') : t('Stop')}
        </AppButton>
      </div>
    </div>
  );
}
