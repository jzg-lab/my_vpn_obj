"""Keep retired service templates and their references accessible for history."""

from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection

from .engine import Migration


def _upgrade(connection: Connection) -> None:
    if "archived" not in {c["name"] for c in inspect(connection).get_columns("service_plans")}:
        connection.execute(
            text("ALTER TABLE service_plans ADD COLUMN archived BOOLEAN NOT NULL DEFAULT FALSE")
        )


CHAIN_0126_SERVICE_PLAN_ARCHIVE = [
    Migration(id="0126_service_plan_archive", description="Archive service plans", upgrade=_upgrade)
]
