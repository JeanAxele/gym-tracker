"""Pydantic schemas for the auth module.

Defines request/response shapes for register, login, current-user and tokens.
Pydantic does most of the validation work (email format, password length, etc.).
"""

from datetime import datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field


def _normalize_email(value: str) -> str:
    """New accounts are stored lowercase: phones often capitalize the first letter."""
    return value.strip().lower()


def _no_null_character(value: str) -> str:
    if "\0" in value:  # bcrypt refuses it, and no keyboard types it
        raise ValueError("must not contain null characters")
    return value


Password = Annotated[str, AfterValidator(_no_null_character)]
NewEmail = Annotated[EmailStr, AfterValidator(_normalize_email)]


class UserCreate(BaseModel):
    """Registration payload."""

    email: NewEmail
    password: Password = Field(min_length=8, max_length=128)


class UserLogin(BaseModel):
    """Login payload."""

    email: EmailStr  # as typed: the service compares it ignoring case
    password: Password = Field(min_length=1, max_length=128)


class UserOut(BaseModel):
    """Public user representation (never exposes hashed_password)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    created_at: datetime


class Token(BaseModel):
    """JWT response."""

    access_token: str
    token_type: str = "bearer"
