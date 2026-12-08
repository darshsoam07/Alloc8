"""initial schema: billing ledger, AI request events, GPU utilization

Revision ID: 001
Revises:
"""
from alembic import op

revision = "001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # billed_cost is NUMERIC(14,2): the synthetic data is in cents. Widen it in the FOCUS import
    # commit if real billing needs more precision.
    op.execute("""
        CREATE TABLE billing_line_items (
            id              BIGSERIAL PRIMARY KEY,
            day             INTEGER NOT NULL,
            charge_date     DATE NOT NULL,
            service         TEXT NOT NULL,
            resource        TEXT NOT NULL,
            team            TEXT,
            billed_cost     NUMERIC(14,2) NOT NULL,
            source          TEXT NOT NULL DEFAULT 'synthetic',
            source_row_key  TEXT
        )""")
    # Idempotent imports: the same (source, row key) can only land once.
    op.execute("""
        CREATE UNIQUE INDEX uq_billing_source_row
        ON billing_line_items (source, source_row_key) WHERE source_row_key IS NOT NULL""")
    op.execute("""
        CREATE TABLE ai_request_events (
            event_id       TEXT NOT NULL,
            ts             TIMESTAMPTZ NOT NULL,
            seq            BIGINT NOT NULL,
            day            INTEGER NOT NULL,
            hour           INTEGER NOT NULL,
            customer_id    TEXT NOT NULL,
            feature        TEXT NOT NULL,
            task           TEXT NOT NULL,
            model          TEXT NOT NULL,
            input_tokens   INTEGER NOT NULL,
            output_tokens  INTEGER NOT NULL,
            cached_tokens  INTEGER NOT NULL DEFAULT 0,
            retries        INTEGER NOT NULL DEFAULT 0,
            latency_ms     INTEGER NOT NULL,
            PRIMARY KEY (event_id, ts)
        )""")
    op.execute("CREATE INDEX ix_events_seq ON ai_request_events (seq)")
    op.execute("""
        CREATE TABLE gpu_utilization (
            id    BIGSERIAL PRIMARY KEY,
            day   INTEGER NOT NULL,
            node  TEXT NOT NULL,
            util  NUMERIC(5,3) NOT NULL
        )""")
    # Use TimescaleDB when it is installed (the pinned timescale/timescaledb image); plain
    # Postgres still works, just without a hypertable.
    op.execute("""
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'timescaledb') THEN
                CREATE EXTENSION IF NOT EXISTS timescaledb;
                PERFORM create_hypertable('ai_request_events', 'ts', if_not_exists => TRUE);
            END IF;
        END
        $$""")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS gpu_utilization")
    op.execute("DROP TABLE IF EXISTS ai_request_events")
    op.execute("DROP TABLE IF EXISTS billing_line_items")
