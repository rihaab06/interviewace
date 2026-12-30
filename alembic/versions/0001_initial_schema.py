"""Initial persistent InterviewAce schema

Revision ID: 0001_initial_schema
Revises: 
Create Date: 2026-11-17 00:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "schema_migrations",
        sa.Column("version", sa.String(length=100), primary_key=True),
        sa.Column("description", sa.String(length=255), nullable=False),
        sa.Column("applied_at", sa.String(length=64), nullable=False),
    )
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False, unique=True),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("created_at", sa.Text(), nullable=False),
    )
    op.create_table(
        "user_roles",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role_name", sa.String(length=150), nullable=False),
        sa.Column("current_level", sa.String(length=40), nullable=False, server_default="Beginner"),
        sa.Column("is_custom", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column("roadmap_json", sa.Text(), nullable=False),
        sa.Column("created_at", sa.Text(), nullable=False),
    )
    op.create_table(
        "role_topic_progress",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_role_id", sa.Integer(), sa.ForeignKey("user_roles.id", ondelete="CASCADE"), nullable=False),
        sa.Column("level", sa.String(length=40), nullable=False),
        sa.Column("topic", sa.String(length=200), nullable=False),
        sa.Column("covered", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column("best_score", sa.Float(), nullable=False, server_default=sa.text("0.0")),
    )
    op.create_table(
        "sessions",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_role_id", sa.Integer(), sa.ForeignKey("user_roles.id", ondelete="CASCADE"), nullable=False),
        sa.Column("level", sa.String(length=40), nullable=False),
        sa.Column("topic", sa.String(length=200), nullable=False),
        sa.Column("content_score", sa.Float(), nullable=False),
        sa.Column("rubric_json", sa.Text(), nullable=False),
        sa.Column("facial_summary_json", sa.Text(), nullable=False),
        sa.Column("feedback_json", sa.Text(), nullable=False),
        sa.Column("created_at", sa.Text(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("sessions")
    op.drop_table("role_topic_progress")
    op.drop_table("user_roles")
    op.drop_table("users")
    op.drop_table("schema_migrations")
