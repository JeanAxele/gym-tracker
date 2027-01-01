"""Export HTTP routes.

Endpoints (mounted under /api/export by main.py):
    GET    /export/token      login JWT
    POST   /export/token      login JWT, returns the token once
    DELETE /export/token      login JWT
    GET    /export/workouts   export token

The two credentials are not interchangeable: an export token opens nothing but
`GET /export/workouts`, so it can be given to a report without giving the account.
It travels in the Authorization header only, because URLs end up in server logs.
"""

from typing import Optional

from fastapi import APIRouter, Depends, Query, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.auth.models import User
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.core.exceptions import AuthError
from app.core.response import ok
from app.core.utc import InputDate
from app.export import service

router = APIRouter()

export_scheme = HTTPBearer(auto_error=False, description="Export token (gte_...)")


def get_export_user_id(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(export_scheme),
    db: Session = Depends(get_db),
) -> int:
    if credentials is None:
        raise AuthError("Not authenticated")
    return service.user_id_for_token(db, credentials.credentials)


@router.get("/token")
def token_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    """Tell whether an export token exists. Never returns the token."""
    return ok(service.token_status(db, current_user.id))


@router.post("/token", status_code=status.HTTP_201_CREATED)
def create_token(
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    """Create the export token, replacing the previous one. Shown only here."""
    response.headers["Cache-Control"] = "no-store"
    return ok(service.create_token(db, current_user.id))


@router.delete("/token")
def revoke_token(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    """Revoke the export token. Idempotent."""
    service.revoke_token(db, current_user.id)
    return ok(None)


@router.get("/workouts")
def export_workouts(
    response: Response,
    from_date: Optional[InputDate] = Query(default=None, alias="from"),
    to_date: Optional[InputDate] = Query(default=None, alias="to"),
    db: Session = Depends(get_db),
    user_id: int = Depends(get_export_user_id),
) -> dict:
    """Workouts with their recorded sets. Defaults to the last 28 days."""
    response.headers["Cache-Control"] = "no-store"
    return ok(service.export_training(db, user_id, from_date, to_date))
