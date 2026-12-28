// Hands-free voice mode control for the live Session editor.
// Inactive: one button (disabled offline). Active: sticky status card.

import { t } from '@/lib/i18n.js';
import { exerciseNameLabel } from '@/lib/exerciseNames.js';
import { Headphones, Loader2, Mic, Square, Volume2 } from 'lucide-react';

import AppButton from '@/components/ui/AppButton.jsx';

function errorText(code) {
  if (code === 'microphone_denied') return t('Microphone blocked: allow it in the site settings.');
  if (code === 'unavailable') return t('Speech recognition stopped. Try again.');
  return null;
}

export default function VoiceWorkoutPanel({ voice, phrases }) {
  const { active, online, supported, state } = voice;

  if (!active) {
    const hint = !online
      ? t('Voice works only online: keep logging by hand.')
      : !supported
        ? t('This browser has no speech recognition (use Chrome).')
        : !voice.ready
          ? t('Wait for the workout to sync with the server.')
          : errorText(voice.error);
    return (
      <div className="flex flex-col gap-1.5">
        <AppButton
          type="button"
          variant="outline"
          block
          disabled={!online || !supported || !voice.ready}
          onClick={() => voice.start()}
        >
          <Headphones className="h-4 w-4" aria-hidden="true" />
          {t('Voice mode')}
        </AppButton>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
    );
  }

  let status;
  let StatusIcon = Mic;
  if (voice.speaking) {
    status = t('Speaking…');
    StatusIcon = Volume2;
  } else if (state.busy) {
    status = t('Working…');
    StatusIcon = Loader2;
  } else if (voice.listening) {
    status = t('Listening');
  } else {
    status = t('Restarting the microphone…');
  }

  return (
    <section
      aria-live="polite"
      className="sticky top-2 z-20 flex flex-col gap-2 rounded-xl border border-primary/40 bg-card p-3 shadow-lg"
    >
      <div className="flex items-center gap-2">
        <span className="relative flex h-2.5 w-2.5">
          {voice.listening && !voice.speaking ? (
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-60" />
          ) : null}
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-primary" />
        </span>
        <StatusIcon
          className={`h-4 w-4 text-muted-foreground ${state.busy && !voice.speaking ? 'animate-spin' : ''}`}
          aria-hidden="true"
        />
        <span className="flex-1 text-sm font-semibold">{status}</span>
        <AppButton type="button" variant="destructive" onClick={voice.stop}>
          <Square className="h-3.5 w-3.5" aria-hidden="true" />
          {t('Stop|voice')}
        </AppButton>
      </div>

      {state.plan ? (
        <p className="text-sm">
          <span className="font-semibold">{exerciseNameLabel(state.plan.name)}</span> ·{' '}
          {t('set {done}/{total}, say', state.plan)} <em>{voice.phrases.setDone}</em>
        </p>
      ) : null}

      {state.finishPending ? (
        <p className="text-sm font-medium text-amber-600 dark:text-amber-400">
          {t('Finishing the workout. To stop, say')} <em>{voice.phrases.undo}</em>
        </p>
      ) : null}

      {state.choices ? (
        <ol className="list-decimal pl-5 text-sm">
          {state.choices.map((label) => (
            <li key={label}>{label}</li>
          ))}
        </ol>
      ) : null}

      <dl className="grid grid-cols-[auto,1fr] gap-x-2 gap-y-0.5 text-xs">
        <dt className="text-muted-foreground">{t('Heard')}</dt>
        <dd className="truncate">{voice.interim || state.lastHeard || '—'}</dd>
        <dt className="text-muted-foreground">{t('Reply')}</dt>
        <dd>{state.lastSpoken || '—'}</dd>
      </dl>
      {state.lastIgnored ? (
        <p className="text-xs text-muted-foreground">
          {t('Ignored (not a command): “{text}”', { text: state.lastIgnored })}
        </p>
      ) : null}
      {phrases ? (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer py-1 font-medium">{t('What can I say?')}</summary>
          <ul className="flex flex-col gap-1 pt-1">
            {phrases.map((phrase) => <li key={phrase}>“{phrase}”</li>)}
          </ul>
        </details>
      ) : null}
      {!voice.wakeLockHeld ? (
        <p className="text-xs text-muted-foreground">
          {t('The screen may turn off: keep it on, listening stops when it is off.')}
        </p>
      ) : null}
    </section>
  );
}
