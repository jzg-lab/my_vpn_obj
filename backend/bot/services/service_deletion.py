"""An explicit single-service deletion is durable until panel access is gone."""

from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import sessionmaker

from bot.services.panel_api_service import PanelApiService
from bot.services.panel_dry_run_api_service import PanelDryRunApiService
from bot.services.service_operations import record_revocation_result
from bot.services.service_panel_state import locked_service, owns_identity
from db.dal.service_delivery_dal import purge_disconnected_service, request_service_revocation
from db.dal.service_operations_dal import begin_execution
from db.dal.user_services_dal import ServiceConflict
from db.service_models import ServiceConnection, UserService


async def delete_service(
    session_factory: sessionmaker,
    panel: PanelApiService | None,
    *,
    service_id: str,
    user_id: int,
    actor_id: int,
    expected_revision: int,
) -> bool:
    """Accept one scoped command, then try now. The provisioning worker also resumes it."""
    async with session_factory() as session:
        service, _, _ = await request_service_revocation(
            session,
            user_id=user_id,
            service_id=service_id,
            expected_revision=expected_revision,
            actor_id=actor_id,
            idempotency_key=f"delete:{service_id}:{expected_revision}",
            reason="",
            permanent=True,
        )
        connection = await session.get(ServiceConnection, service_id)
        assert connection is not None
        if connection.state == "revoked" and connection.revoked_at is not None:
            await purge_disconnected_service(session, service, connection)
            await session.commit()
            return True
        if panel is None or isinstance(panel, PanelDryRunApiService):
            raise ServiceConflict("service_connection_unconfirmed", 503)
        intent = (service.user_id, service.revision)
        await session.commit()

    async with session_factory() as session:
        locked = await locked_service(session, service_id, expected_intent=intent)
        if locked is None:
            # A concurrent worker can finish between the two transactions.
            return await session.get(UserService, service_id) is None
        return await finish_deletion(session, locked[1], locked[2], panel)


async def finish_deletion(
    session: AsyncSession,
    service: UserService,
    connection: ServiceConnection,
    panel: PanelApiService,
) -> bool:
    """Keep the owner lock through stop, read-back and the final local transaction."""
    if (
        isinstance(panel, PanelDryRunApiService)
        or service.desired_status != "cancelled"
        or connection.delete_requested_at is None
        or connection.replacement_order_id is not None
    ):
        return False
    connection.attempted_at = datetime.now(UTC)
    connection.sync_error = "service_revoke_pending"
    await begin_execution(session, service, "revocation", create=True)
    try:
        absent = await _disconnect(panel, connection)
    except Exception:
        # Network failures may contain credentials. Only persist the retry state.
        absent = False
    if absent:
        connection.state = "revoked"
        connection.revoked_at = datetime.now(UTC)
        await purge_disconnected_service(session, service, connection)
    else:
        await record_revocation_result(session, service, connection)
    await session.commit()
    return absent


async def _disconnect(panel: PanelApiService, connection: ServiceConnection) -> bool:
    """Do not mistake a timeout, a foreign identity or an in-flight create for absence."""
    reference = connection.panel_user_uuid
    if reference is None:
        users = await panel.get_users_by_filter(username=connection.username)
        if users is None or len(users) > 1:
            return False
        if not users:
            return connection.state == "pending"
        if not owns_identity(users[0], connection):
            connection.sync_error = "panel_identity_conflict"
            return False
        reference = str(users[0]["uuid"])
        connection.panel_user_uuid = reference

    lookup = await panel.get_user_by_uuid_lookup(reference)
    if lookup.get("not_found") is True:
        # A stale UUID must not leave a replacement identity behind.
        return await panel.get_users_by_filter(username=connection.username) == []
    remote = lookup.get("user") if lookup.get("ok") is True else None
    if not isinstance(remote, dict) or not owns_identity(remote, connection):
        if isinstance(remote, dict):
            connection.sync_error = "panel_identity_conflict"
        return False
    await panel.update_user_status_on_panel(reference, False)
    stopped = await panel.get_user_by_uuid_lookup(reference)
    remote = stopped.get("user") if stopped.get("ok") is True else None
    if (
        not isinstance(remote, dict)
        or not owns_identity(remote, connection)
        or remote.get("status") not in {"DISABLED", "EXPIRED", "LIMITED"}
    ):
        return False
    # A lost DELETE response is safe: the durable request resumes at the lookup above.
    await panel.delete_user_from_panel(reference)
    result = await panel.get_user_by_uuid_lookup(reference)
    return (
        result.get("not_found") is True
        and await panel.get_users_by_filter(username=connection.username) == []
    )
