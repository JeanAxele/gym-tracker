// HomePage - landing screen after auth. Fetches the workout history and renders
// it with loading / error / empty states. CTA to create a new workout.

import { t } from '@/lib/i18n.js';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Dumbbell, Mic, Plus, Loader2, AlertCircle, RotateCw } from 'lucide-react';

import useAuth from '@/hooks/useAuth.js';
import useOnlineStatus from '@/hooks/useOnlineStatus.js';
import useAsync from '@/hooks/useAsync.js';
import { createWorkout, listWorkouts } from '@/api/workouts.js';
import { listTemplates, startTemplate } from '@/api/templates.js';
import PageContainer from '@/components/ui/PageContainer.jsx';
import StatusView from '@/components/ui/StatusView.jsx';
import AppButton, { buttonVariants } from '@/components/ui/AppButton.jsx';
import VoiceAssistantSheet from '@/components/assistant/VoiceAssistantSheet.jsx';
import VoiceWorkoutPanel from '@/components/assistant/VoiceWorkoutPanel.jsx';
import useVoiceWorkout from '@/hooks/useVoiceWorkout.js';
import { preferredLocale } from '@/lib/speech.js';
import { voiceHelp } from '@/lib/voiceHelp.js';
import { getAssistantLocale } from '@/utils/storage.js';
import { createdWorkoutId } from '@/lib/assistant.js';
import { cn } from '@/lib/utils.js';
import useLocalHistory from '@/hooks/useLocalHistory.js';
import WorkoutList from '@/components/workouts/WorkoutList.jsx';

export default function HomePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const name = user?.email ? user.email.split('@')[0] : t('athlete');
  const [assistantOpen, setAssistantOpen] = useState(false);

  const { data: workouts, error, loading, reload } = useAsync(listWorkouts, []);
  const online = useOnlineStatus();
  const history = useLocalHistory();

  // Voice mode goes on in the workout page (see `location.state.voice` there).
  const goTo = (id) => navigate(`/workouts/${id}/edit`, { state: { voice: true } });
  const locale = preferredLocale(getAssistantLocale(), navigator.language);
  const voice = useVoiceWorkout({
    locale,
    home: {
      openWorkout: () => workouts?.find((workout) => !workout.ended_at) ?? null,
      templates: listTemplates,
      startWorkout: async (workoutName) => goTo((await createWorkout({ name: workoutName })).id),
      startTemplate: async (id) => goTo((await startTemplate(id)).id),
      open: goTo,
    },
  });

  const handleAssistantExecuted = (executeResult) => {
    const created = createdWorkoutId(executeResult);
    if (created) {
      navigate(`/workouts/${created}/edit`, { replace: true });
      return;
    }
    reload();
  };

  return (
    <PageContainer className="flex flex-col gap-6">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-sm text-muted-foreground">{t('Welcome back Soldier!')}</p>
          <h1 className="truncate text-2xl font-bold capitalize tracking-tight">{name}</h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setAssistantOpen(true)}
            disabled={!online}
            aria-label={t('Voice assistant')}
            title={online ? t('Voice assistant') : t('Voice assistant needs a connection')}
            className="inline-flex disabled:pointer-events-none disabled:opacity-40 h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Mic className="h-5 w-5" aria-hidden="true" />
          </button>
          {workouts?.length > 0 && (
            <Link
              to="/workouts/new"
              className={cn(buttonVariants({ size: 'sm' }))}
              aria-label={t('New workout')}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('New')}
            </Link>
          )}
        </div>
      </header>

      {!loading && <VoiceWorkoutPanel voice={voice} phrases={voiceHelp(locale, true)} />}

      {loading ? (
        <StatusView
          icon={Loader2}
          spinIcon
          title={t('Loading workouts…')}
          description={t('Fetching your training history.')}
        />
      ) : error ? (
        <StatusView
          icon={AlertCircle}
          tone="destructive"
          title={t("Couldn't load workouts")}
          description={error}
        >
          <AppButton variant="outline" onClick={reload}>
            <RotateCw className="h-4 w-4" aria-hidden="true" />
            {t('Try again')}
          </AppButton>
        </StatusView>
      ) : (workouts ?? []).length === 0 ? (
        <StatusView
          icon={Dumbbell}
          title={t('No workouts yet')}
          description={t('Log your first session to start tracking your progress.')}
        >
          <Link to="/workouts/new" className={cn(buttonVariants({ size: 'lg' }), 'mt-1')}>
            <Plus className="h-5 w-5" aria-hidden="true" />
            {t('New workout')}
          </Link>
        </StatusView>
      ) : (
        <WorkoutList workouts={workouts} history={history} />
      )}

      <VoiceAssistantSheet
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        onExecuted={handleAssistantExecuted}
      />
    </PageContainer>
  );
}
