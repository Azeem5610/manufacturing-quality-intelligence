"""add image_bytes columns for ephemeral host resilience

Revision ID: 0002_add_image_bytes
Revises: 0001_initial_inspections
Create Date: 2026-12-15
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002_add_image_bytes"
down_revision: Union[str, None] = "0001_initial_inspections"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("inspections", sa.Column("image_bytes", sa.LargeBinary(), nullable=True))
    op.add_column("inspections", sa.Column("annotated_image_bytes", sa.LargeBinary(), nullable=True))


def downgrade() -> None:
    op.drop_column("inspections", "annotated_image_bytes")
    op.drop_column("inspections", "image_bytes")
