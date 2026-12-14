"""create inspections table

Revision ID: 0001_initial_inspections
Revises:
Create Date: 2026-12-15
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0001_initial_inspections"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "inspections",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("image_path", sa.String(), nullable=False),
        sa.Column("annotated_image_path", sa.String(), nullable=True),
        sa.Column("section", sa.String(), nullable=False),
        sa.Column("defects", sa.JSON(), nullable=False),
        sa.Column("suggestion", sa.String(), nullable=False),
        sa.Column("final_decision", sa.String(), nullable=True),
        sa.Column(
            "is_sample",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_inspections_id", "inspections", ["id"], unique=False)
    op.create_index("ix_inspections_section", "inspections", ["section"], unique=False)
    op.create_index("ix_inspections_suggestion", "inspections", ["suggestion"], unique=False)
    op.create_index("ix_inspections_final_decision", "inspections", ["final_decision"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_inspections_final_decision", table_name="inspections")
    op.drop_index("ix_inspections_suggestion", table_name="inspections")
    op.drop_index("ix_inspections_section", table_name="inspections")
    op.drop_index("ix_inspections_id", table_name="inspections")
    op.drop_table("inspections")
