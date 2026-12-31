import { t } from '@/lib/i18n.js';
import { muscleGroupLabel } from '@/lib/exerciseNames.js';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Pencil,
  Trash2,
  Loader2,
  AlertCircle,
  RotateCw,
  Dumbbell,
  Check,
} from 'lucide-react';

import { completeWorkout, deleteWorkout, getWorkout } from '@/api/workouts.js';
import useAsync from '@/hooks/useAsync.js';
import { formatDate } from '@/utils/format.js';
import {
  exerciseDisplayName,
  finishWarningText,
  formatPlannedHint,
  formatSetLine,
  isArchivedExercise,
  rowsForWorkoutExercise,
} from '@/lib/tracking.js';
import PageContainer from '@/components/ui/PageContainer.jsx';
import StatusView from '@/components/ui/StatusView.jsx';
import AppButton, { buttonVariants } from '@/components/ui/AppButton.jsx';
import Modal from '@/components/ui/Modal.jsx';
import FinishWarning from '@/components/workouts/FinishWarning.jsx';
import SaveAsTemplateDialog from '@/components/workouts/SaveAsTemplateDialog.jsx';
import { cn } from '@/lib/utils.js';
import useLocalHistory from '@/hooks/useLocalHistory.js';
import { formatVolume, recordSetId, workoutTotals } from '@/lib/history.js';

function ExerciseSection({ workoutExercise, recordId }) {
  const { exercise, sets = [] } = workoutExercise;
  const orderedSets = [...sets].sort((a, b) => a.order_index - b.order_index);
  const hint = formatPlannedHint(workoutExercise);

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div>
        <p className="font-semibold leading-tight">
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
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </div>

      {orderedSets.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {orderedSets.map((set, index) => (
            <li
              key={set.id}
              className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-2 text-sm"
            >
              <span className="font-medium text-muted-foreground">
                {t('Set {n}', { n: index + 1 })}
                {set.id === recordId && (
                  <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                    {t('New record')}
                  </span>
                )}
              </span>
              <span className="font-semibold tabular-nums">
                {formatSetLine(set)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t('No sets logged yet.')}</p>
      )}
    </div>
  );
}

export default function WorkoutDetailPage() {
  const navigate = useNavigate();
  const { id } = useParams();

  const { data: workout, error, loading, reload, setData } = useAsync(
    () => getWorkout(id),
    [id]
  );

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishWarning, setFinishWarning] = useState(null);
  const [actionError, setActionError] = useState(null);

  const handleDelete = async () => {
    setDeleting(true);
    setActionError(null);
    try {
      await deleteWorkout(id);
      navigate('/home', { replace: true });
    } catch (err) {
      setActionError(err?.message || t('Could not delete the workout.'));
      setDeleting(false);
    }
  };

  const handleFinish = async ({ confirmed = false } = {}) => {
    const warning = confirmed ? null : finishWarningText(
      workout.exercises.map((item) => ({ exercise: item.exercise, rows: rowsForWorkoutExercise(item) }))
    );
    setFinishWarning(warning);
    if (warning) return;
    setFinishing(true);
    setActionError(null);
    try {
      const updated = await completeWorkout(id);
      setData(updated);
    } catch (err) {
      setActionError(err?.message || t('Could not finish the workout.'));
    } finally {
      setFinishing(false);
    }
  };

  const orderedExercises = workout
    ? [...(workout.exercises || [])].sort((a, b) => a.order_index - b.order_index)
    : [];
  const isActive = workout?.ended_at == null;
  const history = useLocalHistory();
  const totals = workoutTotals(workout);

  return (
    <PageContainer className="flex flex-col gap-6">
      <header className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => navigate('/home')}
          aria-label={t('Back to home')}
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      {loading ? (
        <StatusView
          icon={Loader2}
          spinIcon
          title={t('Loading workout…')}
          description={t('Fetching the session details.')}
        />
      ) : error ? (
        <StatusView
          icon={AlertCircle}
          tone="destructive"
          title={t("Couldn't load workout")}
          description={error}
        >
          <AppButton variant="outline" onClick={reload}>
            <RotateCw className="h-4 w-4" aria-hidden="true" />
            {t('Try again')}
          </AppButton>
        </StatusView>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight">{workout.name}</h1>
              <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                {isActive ? t('Active') : t('Completed')}
              </span>
            </div>
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Calendar className="h-4 w-4" aria-hidden="true" />
              {formatDate(workout.date)}
            </p>
            {totals.sets > 0 && (
              <p className="text-sm text-muted-foreground">
                {totals.exercises} {totals.exercises === 1 ? t('exercise') : t('exercises')} · {totals.sets}{' '}
                {totals.sets === 1 ? t('set') : t('sets')}
                {totals.volume > 0 && ` · ${formatVolume(totals.volume)} ${t('lifted')}`}
              </p>
            )}
          </div>

          {actionError && (
            <p className="text-sm font-medium text-destructive">{actionError}</p>
          )}

          {isActive && (
            <AppButton block size="lg" loading={finishing} onClick={() => handleFinish()}>
              <Check className="h-4 w-4" aria-hidden="true" />
              {finishing ? t('Finishing…') : t('Finish Workout')}
            </AppButton>
          )}

          <div className="flex gap-3">
            <Link
              to={`/workouts/${id}/edit`}
              className={cn(buttonVariants({ variant: 'outline' }), 'flex-1')}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              {t('Edit')}
            </Link>
            <AppButton
              variant="destructive"
              className="flex-1"
              onClick={() => setConfirmOpen(true)}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {t('Delete')}
            </AppButton>
          </div>

          <AppButton variant="ghost" block onClick={() => setSaveOpen(true)}>
            {t('Save as My Template')}
          </AppButton>

          {orderedExercises.length > 0 ? (
            <div className="flex flex-col gap-3">
              {orderedExercises.map((we) => (
                <ExerciseSection
                  key={we.id}
                  workoutExercise={we}
                  recordId={recordSetId(history, workout, we)}
                />
              ))}
            </div>
          ) : (
            <StatusView
              icon={Dumbbell}
              title={t('No exercises')}
              description={t("This workout doesn't have any exercises yet.")}
            />
          )}
        </>
      )}

      <FinishWarning
        text={finishWarning}
        onBack={() => setFinishWarning(null)}
        onConfirm={() => handleFinish({ confirmed: true })}
      />

      <Modal
        open={confirmOpen}
        title={t('Delete workout?')}
        onClose={() => (deleting ? null : setConfirmOpen(false))}
      >
        <div className="flex flex-col gap-4 p-4">
          <p className="text-sm text-muted-foreground">
            {t('This permanently deletes “{name}” with all its exercises and sets. It cannot be undone.', { name: workout?.name })}
          </p>
          <AppButton
            variant="destructive"
            block
            loading={deleting}
            onClick={handleDelete}
          >
            {deleting ? t('Deleting…') : t('Delete workout')}
          </AppButton>
          <AppButton
            variant="ghost"
            block
            disabled={deleting}
            onClick={() => setConfirmOpen(false)}
          >
            {t('Cancel')}
          </AppButton>
        </div>
      </Modal>

      {workout && (
        <SaveAsTemplateDialog
          open={saveOpen}
          workoutId={id}
          workoutName={workout.name}
          onClose={() => setSaveOpen(false)}
          onSaved={(template) => navigate(`/templates/${template.id}`)}
        />
      )}
    </PageContainer>
  );
}
