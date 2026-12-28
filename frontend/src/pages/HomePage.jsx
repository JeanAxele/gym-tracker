// HomePage - landing screen after auth. Fetches the workout history and renders
// it with loading / error / empty states. CTA to create a new workout.

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Dumbbell, Mic, Plus, Loader2, AlertCircle, RotateCw } from 'lucide-react';

import useAuth from '@/hooks/useAuth.js';
import useOnlineStatus from '@/hooks/useOnlineStatus.js';
import useAsync from '@/hooks/useAsync.js';
import { listWorkouts } from '@/api/workouts.js';
import PageContainer from '@/components/ui/PageContainer.jsx';
import StatusView from '@/components/ui/StatusView.jsx';
import AppButton, { buttonVariants } from '@/components/ui/AppButton.jsx';
import VoiceAssistantSheet from '@/components/assistant/VoiceAssistantSheet.jsx';
import { createdWorkoutId } from '@/lib/assistant.js';
import { cn } from '@/lib/utils.js';
import useLocalHistory from '@/hooks/useLocalHistory.js';
import WorkoutList from '@/components/workouts/WorkoutList.jsx';

export default function HomePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const name = user?.email ? user.email.split('@')[0] : 'atleta';
  const [assistantOpen, setAssistantOpen] = useState(false);

  const { data: workouts, error, loading, reload } = useAsync(listWorkouts, []);
  const online = useOnlineStatus();
  const history = useLocalHistory();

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
          <p className="text-sm text-muted-foreground">Bentornato, soldato!</p>
          <h1 className="truncate text-2xl font-bold capitalize tracking-tight">{name}</h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setAssistantOpen(true)}
            disabled={!online}
            aria-label="Assistente vocale"
            title={online ? 'Assistente vocale' : 'L’assistente vocale ha bisogno della rete'}
            className="inline-flex disabled:pointer-events-none disabled:opacity-40 h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Mic className="h-5 w-5" aria-hidden="true" />
          </button>
          {workouts?.length > 0 && (
            <Link
              to="/workouts/new"
              className={cn(buttonVariants({ size: 'sm' }))}
              aria-label="Nuovo allenamento"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nuovo
            </Link>
          )}
        </div>
      </header>

      {loading ? (
        <StatusView
          icon={Loader2}
          spinIcon
          title="Carico gli allenamenti…"
          description="Recupero il tuo storico."
        />
      ) : error ? (
        <StatusView
          icon={AlertCircle}
          tone="destructive"
          title="Allenamenti non caricati"
          description={error}
        >
          <AppButton variant="outline" onClick={reload}>
            <RotateCw className="h-4 w-4" aria-hidden="true" />
            Riprova
          </AppButton>
        </StatusView>
      ) : (workouts ?? []).length === 0 ? (
        <StatusView
          icon={Dumbbell}
          title="Ancora nessun allenamento"
          description="Registra il primo per vedere i tuoi progressi."
        >
          <Link to="/workouts/new" className={cn(buttonVariants({ size: 'lg' }), 'mt-1')}>
            <Plus className="h-5 w-5" aria-hidden="true" />
            Nuovo allenamento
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
