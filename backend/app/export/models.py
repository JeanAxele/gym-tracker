"""SQLAlchemy ORM model for the export token."""

from sqlalchemy import Column, ForeignKey, Integer, String

from app.core.database import Base
from app.core.utc import UtcDateTime, utc_now


class ExportToken(Base):
    """The one export token of a user. Only its SHA-256 is stored, never the token."""

    __tablename__ = "export_tokens"

    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    token_hash = Column(String(64), nullable=False, unique=True)
    created_at = Column(UtcDateTime, nullable=False, default=utc_now)
