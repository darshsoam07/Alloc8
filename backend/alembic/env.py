from alembic import context
from logging.config import fileConfig
from sqlalchemy import pool

from app.storage.postgres import make_engine

config = context.config
if config.config_file_name:
    fileConfig(config.config_file_name)


def run_migrations_online() -> None:
    engine = make_engine()  # reads DATABASE_URL; never prints it
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=None)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    raise SystemExit("Offline mode is not supported; set DATABASE_URL and run online.")
run_migrations_online()
