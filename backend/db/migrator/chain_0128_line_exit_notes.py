"""Keep administrator-observed exit addresses separate from dedicated inventory."""

from sqlalchemy import text
from sqlalchemy.engine import Connection

from .engine import Migration


def _upgrade(connection: Connection) -> None:
    connection.execute(
        text("""CREATE TABLE IF NOT EXISTS line_exit_notes (
        host_id VARCHAR(36) PRIMARY KEY,
        ip_address VARCHAR(45),
        network VARCHAR(16) NOT NULL,
        usage VARCHAR(16) NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL
    )""")
    )


CHAIN_0128_LINE_EXIT_NOTES = [
    Migration(id="0128_line_exit_notes", description="Record line exit notes", upgrade=_upgrade)
]
