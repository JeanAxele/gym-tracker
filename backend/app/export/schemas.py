"""Pydantic schemas for the training export.

The export holds training data only: no email, user id or other account detail.
"""

from datetime import date as _date
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, field_serializer

from app.core.utc import serialize_utc


class ExportTokenStatus(BaseModel):
    active: bool
    created_at: Optional[datetime] = None

    @field_serializer("created_at")
    def _timestamp(self, value: Optional[datetime]) -> Optional[str]:
        return serialize_utc(value)


class ExportTokenCreated(ExportTokenStatus):
    """The only response that carries the token itself."""

    token: str


class ExportSet(BaseModel):
    set_type: str
    reps: Optional[int] = None
    weight_kg: Optional[float] = None
    duration_seconds: Optional[int] = None
    distance_meters: Optional[int] = None
    rpe: Optional[float] = None
    rir: Optional[int] = None


class ExportExercise(BaseModel):
    name: str
    muscle_group: Optional[str] = None
    tracking_type: Optional[str] = None
    sets: list[ExportSet]


class ExportWorkout(BaseModel):
    date: _date
    name: str
    completed: bool
    duration_minutes: Optional[int] = None
    exercises: list[ExportExercise]


class TrainingExport(BaseModel):
    from_date: _date
    to_date: Optional[_date] = None
    workouts: list[ExportWorkout]
