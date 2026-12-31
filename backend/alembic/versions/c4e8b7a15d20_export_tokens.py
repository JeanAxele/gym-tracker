"""Add revocable export tokens. Only a new table: no existing row is touched."""

import sqlalchemy as sa
from alembic import op

revision = "c4e8b7a15d20"
down_revision = "a7c1d52e9b34"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "export_tokens",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    op.drop_table("export_tokens")
