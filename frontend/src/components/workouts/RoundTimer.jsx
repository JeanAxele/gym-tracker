// Round timer: choose rounds, work and pause, then a full-screen countdown readable
// from a distance. Every completed round is saved as a set.

import { useState } from 'react';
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
  ['rounds', 'Round', ROUND_OPTIONS, String],
  ['work', 'Durata del round', WORK_OPTIONS, formatClock],
  ['pause', 'Pausa', PAUSE_OPTIONS, (seconds) => (seconds ? formatClock(seconds) : 'Nessuna')],
];

export default function RoundTimer({ exercise, onRound, onClose }) {
  const group = exercise?.muscle_group;
  const [config, setConfig] = useState(() => loadRoundConfig(group));
  const timer = useRoundTimer(onRound);
  const name = exerciseDisplayName(exercise);

  if (!timer.active) {
    return (
      <Modal open title={`Timer a round: ${name}`} onClose={onClose}>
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
            Parte dopo 10 secondi. Ogni round finito viene salvato come serie.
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
            Avvia
          </AppButton>
        </div>
      </Modal>
    );
  }

  const working = timer.phase?.kind === 'work';
  const title = timer.over
    ? 'Finito!'
    : working ? `Round ${timer.phase.round} di ${timer.rounds}`
      : timer.phase.kind === 'pause' ? 'Pausa' : 'Preparati';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Timer a round in corso"
      className={cn(
        'fixed inset-0 z-50 flex flex-col items-center justify-between px-6 py-8 pb-safe pt-safe',
        working ? 'bg-primary text-primary-foreground' : 'bg-background text-foreground'
      )}
    >
      <p className="max-w-full truncate pt-4 text-lg font-semibold">{name}</p>
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="text-3xl font-bold">{title}</p>
        {timer.over ? (
          <p className="text-lg">I round sono salvati tra le serie.</p>
        ) : (
          <>
            <p role="timer" aria-label="Tempo del round" className="text-[6.5rem] font-extrabold leading-none tabular-nums">
              {formatClock(timer.left)}
            </p>
            {timer.phase.kind === 'pause' && (
              <p className="text-lg">Poi round {timer.phase.round} di {timer.rounds}</p>
            )}
            {timer.paused && <p className="text-lg font-semibold">In pausa</p>}
          </>
        )}
      </div>
      <div className="flex w-full max-w-md flex-col gap-3 pb-4">
        {!timer.over && (
          <div className="flex gap-3">
            <AppButton type="button" variant="secondary" size="lg" className="min-w-0 flex-1 px-2" onClick={timer.toggle}>
              {timer.paused ? <Play className="h-5 w-5" aria-hidden="true" /> : <Pause className="h-5 w-5" aria-hidden="true" />}
              {timer.paused ? 'Riprendi' : 'Pausa'}
            </AppButton>
            <AppButton type="button" variant="secondary" size="lg" className="min-w-0 flex-1 px-2" onClick={timer.next}>
              <SkipForward className="h-5 w-5" aria-hidden="true" />
              {working ? 'Round finito' : 'Salta'}
            </AppButton>
          </div>
        )}
        <AppButton type="button" variant="secondary" size="lg" block onClick={onClose}>
          <X className="h-5 w-5" aria-hidden="true" />
          {timer.over ? 'Chiudi' : 'Interrompi'}
        </AppButton>
      </div>
    </div>
  );
}
