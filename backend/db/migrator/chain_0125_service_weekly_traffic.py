"""Add nullable Panel observations to existing service identities."""

from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection

from .engine import Migration


def _upgrade(connection: Connection) -> None:
    columns = {column["name"] for column in inspect(connection).get_columns("service_connections")}
    for name, sql_type in (
        ("weekly_bytes", "BIGINT"),
        ("weekly_checked_at", "TIMESTAMPTZ"),
        ("weekly_identity", "VARCHAR(36)"),
    ):
        if name not in columns:
            connection.execute(
                text(f"ALTER TABLE service_connections ADD COLUMN {name} {sql_type}")
            )


CHAIN_0125_SERVICE_WEEKLY_TRAFFIC = [
    Migration(
        id="0125_service_weekly_traffic",
        description="Cache seven UTC dates of service traffic",
        upgrade=_upgrade,
    )
]
