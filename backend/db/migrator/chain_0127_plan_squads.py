"""Persist the approved source scopes across worker retries."""

from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection

from .engine import Migration


def _upgrade(connection: Connection) -> None:
    columns = inspect(connection).get_columns("service_connections")
    if not any(c["name"] == "pending_squad_sources" for c in columns):
        connection.execute(
            text("ALTER TABLE service_connections ADD COLUMN pending_squad_sources JSON")
        )


CHAIN_0127_PLAN_SQUADS = [
    Migration(id="0127_plan_squads", description="Track plan group updates", upgrade=_upgrade)
]
