"""Export token lifecycle and the read-only training export."""

import hashlib
import secrets
from datetime import date, timedelta
from typing import Optional

from sqlalchemy.orm import Session, selectinload

from app.core.exceptions import AuthError, ValidationError
from app.core.utc import utc_now
from app.exercises.models import Exercise
from app.export.models import ExportToken
from app.export.schemas import (
    ExportExercise,
    ExportSet,
    ExportTokenCreated,
    ExportTokenStatus,
    ExportWorkout,
    TrainingExport,
)
from app.workouts.models import Workout, WorkoutExercise

TOKEN_PREFIX = "gte_"
DEFAULT_DAYS = 28


def _digest(token: str) -> str:
    # The token is 256 random bits, not a password: a plain hash is enough.
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def token_status(db: Session, user_id: int) -> ExportTokenStatus:
    row = db.get(ExportToken, user_id)
    return ExportTokenStatus(active=row is not None, created_at=row.created_at if row else None)


def create_token(db: Session, user_id: int) -> ExportTokenCreated:
    """Issue a new token. The previous one, if any, stops working."""
    token = TOKEN_PREFIX + secrets.token_urlsafe(32)
    row = db.merge(ExportToken(user_id=user_id, token_hash=_digest(token), created_at=utc_now()))
    db.commit()
    return ExportTokenCreated(active=True, created_at=row.created_at, token=token)


def revoke_token(db: Session, user_id: int) -> None:
    """Idempotent."""
    db.query(ExportToken).filter(ExportToken.user_id == user_id).delete()
    db.commit()


def user_id_for_token(db: Session, token: str) -> int:
    row = db.query(ExportToken).filter(ExportToken.token_hash == _digest(token)).first()
    if row is None:
        raise AuthError("Invalid or revoked export token")
    return row.user_id


def _duration_minutes(workout: Workout) -> Optional[int]:
    # Equal clocks mean the real time is unknown, see core.utc.date_midnight_utc.
    if workout.ended_at is None or workout.ended_at <= workout.started_at:
        return None
    return round((workout.ended_at - workout.started_at).total_seconds() / 60)


def export_training(
    db: Session, user_id: int, from_date: Optional[date], to_date: Optional[date]
) -> TrainingExport:
    """Workouts of one user between two calendar days, both included, oldest first."""
    if from_date is None:
        last_day = to_date or utc_now().date()
        try:
            from_date = last_day - timedelta(days=DEFAULT_DAYS - 1)
        except OverflowError:
            from_date = date.min
    if to_date is not None and from_date > to_date:
        raise ValidationError("from must not be after to")

    query = (
        db.query(Workout)
        .options(
            selectinload(Workout.exercises)
            .selectinload(WorkoutExercise.exercise)
            .selectinload(Exercise.tracking),
            selectinload(Workout.exercises).selectinload(WorkoutExercise.sets),
        )
        .filter(Workout.user_id == user_id, Workout.date >= from_date)
    )
    if to_date is not None:
        query = query.filter(Workout.date <= to_date)

    return TrainingExport(
        from_date=from_date,
        to_date=to_date,
        workouts=[
            ExportWorkout(
                date=workout.date,
                name=workout.name,
                completed=workout.ended_at is not None,
                duration_minutes=_duration_minutes(workout),
                exercises=[
                    ExportExercise(
                        name=item.exercise.name,
                        muscle_group=item.exercise.muscle_group,
                        tracking_type=item.exercise.primary_tracking_type,
                        sets=[
                            ExportSet(
                                set_type=row.set_type,
                                reps=row.reps,
                                weight_kg=row.weight_kg,
                                duration_seconds=row.duration_seconds,
                                distance_meters=row.distance_meters,
                                rpe=row.rpe,
                                rir=row.rir,
                            )
                            for row in item.sets
                        ],
                    )
                    for item in workout.exercises
                ],
            )
            for workout in query.order_by(Workout.date, Workout.started_at, Workout.id)
        ],
    )
