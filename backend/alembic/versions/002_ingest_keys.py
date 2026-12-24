"""Add idempotent OTel event_key on ai_request_events hypertable.

Revision ID: 002_ingest_keys
Revises: 001
Create Date: 2026-12-25
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "002_ingest_keys"
down_revision = "001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "ai_request_events",
        sa.Column("source", sa.Text(), nullable=False, server_default="seed"),
    )
    op.add_column(
        "ai_request_events",
        sa.Column("event_key", sa.Text(), nullable=True),
    )
    # TimescaleDB hypertables partitioned on `ts` require `ts` in every UNIQUE index.
    op.create_index(
        "uq_ai_request_events_event_key_ts",
        "ai_request_events",
        ["event_key", "ts"],
        unique=True,
        postgresql_where=sa.text("event_key IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_ai_request_events_event_key_ts", table_name="ai_request_events")
    op.drop_column("ai_request_events", "event_key")
    op.drop_column("ai_request_events", "source")
