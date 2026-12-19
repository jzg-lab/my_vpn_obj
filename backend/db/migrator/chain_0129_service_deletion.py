"""Opt in to permanent removal without converting historical revocations."""

from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection

from .engine import Migration


def _upgrade(connection: Connection) -> None:
    for table, column in (
        ("service_connections", "delete_requested_at"),
        ("dedicated_exits", "reclaim_pending_since"),
    ):
        if column not in {item["name"] for item in inspect(connection).get_columns(table)}:
            connection.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} TIMESTAMPTZ"))


CHAIN_0129_SERVICE_DELETION = [
    Migration(
        id="0129_service_deletion",
        description="Track pending service deletion and detached dedicated exits",
        upgrade=_upgrade,
    )
]
