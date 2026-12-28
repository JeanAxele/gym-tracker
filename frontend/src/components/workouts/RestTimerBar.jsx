// Countdown between sets. Sticky, not fixed: it stays at the bottom of the screen while
// scrolling, and ends above the bottom nav instead of covering it.

import { t } from '@/lib/i18n.js';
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
        aria-label={t('Rest timer')}
        className={cn(
          'flex w-full items-center gap-2 rounded-2xl border px-3 py-2 shadow-lg',
          over ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card'
        )}
      >
        <Timer className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span className="flex-1 text-2xl font-bold tabular-nums">
          {over ? <span className="text-base">{t('Rest over, next set')}</span> : formatClock(rest.left)}
        </span>
        {!over && (
          <button type="button" className={button} onClick={() => rest.adjust(-15)} aria-label={t('15 seconds less')}>
            −15
          </button>
        )}
        <button type="button" className={button} onClick={() => rest.adjust(15)} aria-label={t('15 seconds more')}>
          +15
        </button>
        <button type="button" className={button} onClick={rest.stop} aria-label={t('Stop rest timer')}>
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
