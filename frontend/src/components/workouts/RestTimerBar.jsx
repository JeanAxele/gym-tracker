// Countdown between sets. Sticky, not fixed: it stays at the bottom of the screen while
// scrolling, and ends above the bottom nav instead of covering it.

import { Timer, X } from 'lucide-react';
import { formatClock } from '@/lib/restTimer.js';
import { cn } from '@/lib/utils.js';

const button =
  'inline-flex h-11 min-w-11 items-center justify-center rounded-lg px-2 text-sm font-semibold ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export default function RestTimerBar({ rest }) {
  if (!rest.visible) return null;
  const over = rest.left === 0;
  return (
    <div className="sticky bottom-3 z-20">
      <div
        role="timer"
        aria-label="Timer di recupero"
        className={cn(
          'flex w-full items-center gap-2 rounded-2xl border px-3 py-2 shadow-lg',
          over ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card'
        )}
      >
        <Timer className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span className="flex-1 text-2xl font-bold tabular-nums">
          {over ? <span className="text-base">Recupero finito, prossima serie</span> : formatClock(rest.left)}
        </span>
        {!over && (
          <button type="button" className={button} onClick={() => rest.adjust(-15)} aria-label="15 secondi in meno">
            −15
          </button>
        )}
        <button type="button" className={button} onClick={() => rest.adjust(15)} aria-label="15 secondi in più">
          +15
        </button>
        <button type="button" className={button} onClick={rest.stop} aria-label="Ferma il timer">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
