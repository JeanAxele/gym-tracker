"""Add boxing and stretching to the global catalog.

A deploy runs migrations, not the seeder, so new predefined exercises travel here.
The data is inlined on purpose: a migration must not change when the seed does.
"""

from datetime import datetime, timezone

import sqlalchemy as sa
from alembic import op

revision = "a7c1d52e9b34"
down_revision = "49c73a76d1a4"
branch_labels = None
depends_on = None

LOCALE = "en"  # DEFAULT_SYNONYM_LOCALE: one bucket for every synonym

EXERCISES = [
    ("heavy-bag", "Heavy Bag", "Boxing", ["Punching Bag", "Sacco", "Boxe al sacco"]),
    ("shadow-boxing", "Shadow Boxing", "Boxing", ["Boxe a vuoto", "Vuoto"]),
    ("pad-work", "Pad Work", "Boxing", ["Colpitori"]),
    ("jump-rope", "Jump Rope", "Boxing", ["Skipping Rope", "Corda", "Salto con la corda"]),
    ("hamstring-stretch", "Hamstring Stretch", "Stretching", ["Allungamento femorali", "Stretching femorali"]),
    ("quad-stretch", "Quad Stretch", "Stretching", ["Allungamento quadricipiti", "Stretching quadricipiti"]),
    ("hip-flexor-stretch", "Hip Flexor Stretch", "Stretching", ["Allungamento flessori dell'anca", "Stretching anca"]),
    ("glute-stretch", "Glute Stretch", "Stretching", ["Allungamento glutei", "Stretching glutei"]),
    ("calf-stretch", "Calf Stretch", "Stretching", ["Allungamento polpacci", "Stretching polpacci"]),
    ("chest-stretch", "Chest Stretch", "Stretching", ["Allungamento petto", "Stretching petto"]),
    ("shoulder-stretch", "Shoulder Stretch", "Stretching", ["Allungamento spalle", "Stretching spalle"]),
    ("back-stretch", "Back Stretch", "Stretching", ["Allungamento schiena", "Stretching schiena"]),
]

exercises = sa.table(
    "exercises",
    sa.column("id", sa.Integer), sa.column("user_id", sa.Integer), sa.column("name", sa.String),
    sa.column("name_normalized", sa.String), sa.column("slug", sa.String),
    sa.column("muscle_group", sa.String), sa.column("is_active", sa.Boolean),
    sa.column("created_at", sa.DateTime),
)
tracking = sa.table(
    "exercise_tracking",
    sa.column("exercise_id", sa.Integer), sa.column("tracking_type", sa.String),
    sa.column("is_primary", sa.Boolean),
)
synonyms = sa.table(
    "exercise_synonyms",
    sa.column("exercise_id", sa.Integer), sa.column("synonym", sa.String),
    sa.column("synonym_normalized", sa.String), sa.column("locale", sa.String),
)


def upgrade():
    db = op.get_bind()
    for slug, name, group, names in EXERCISES:
        taken = db.execute(
            sa.select(exercises.c.id).where(
                exercises.c.user_id.is_(None),
                sa.or_(exercises.c.slug == slug, exercises.c.name_normalized == name.lower()),
            )
        ).first()
        if taken:
            continue
        db.execute(exercises.insert().values(
            name=name, name_normalized=name.lower(), slug=slug, muscle_group=group,
            is_active=True, created_at=datetime.now(timezone.utc).replace(tzinfo=None),
        ))
        exercise_id = db.execute(
            sa.select(exercises.c.id).where(exercises.c.user_id.is_(None), exercises.c.slug == slug)
        ).scalar_one()
        db.execute(tracking.insert().values(
            exercise_id=exercise_id, tracking_type="duration", is_primary=True,
        ))
        for text in names:
            db.execute(synonyms.insert().values(
                exercise_id=exercise_id, synonym=text, synonym_normalized=text.lower(), locale=LOCALE,
            ))


def downgrade():
    # Keep the ones already used in a workout or a template.
    db = op.get_bind()
    slugs = [row[0] for row in EXERCISES]
    used = "SELECT exercise_id FROM workout_exercises UNION SELECT exercise_id FROM template_exercises"
    ids = [row[0] for row in db.execute(
        sa.text(f"SELECT id FROM exercises WHERE user_id IS NULL AND slug IN :slugs AND id NOT IN ({used})")
        .bindparams(sa.bindparam("slugs", expanding=True)), {"slugs": slugs},
    )]
    for table, column in ((synonyms, "exercise_id"), (tracking, "exercise_id"), (exercises, "id")):
        db.execute(table.delete().where(table.c[column].in_(ids)))
