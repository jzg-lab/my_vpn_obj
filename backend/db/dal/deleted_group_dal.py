"""Detach a confirmed missing panel group in the same transaction that releases its gate."""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from config.service_plans import ServicePlanTerms
from db.resource_operation_models import ResourceOperation
from db.service_models import DedicatedExit, ServiceConnection, ServicePlan, UserService


async def detach_deleted_group(session: AsyncSession, operation: ResourceOperation) -> None:
    if operation.operation != "group_delete" or not operation.target_id:
        return
    target = UUID(operation.target_id)
    # The pending operation prevents new references. Read locked rows in the same
    # order as activation so concurrent plan edits and service revisions are preserved.
    for model in (ServicePlan, UserService):
        rows = await session.scalars(
            select(model)
            .where(model.terms["squad_uuids"].as_string().icontains(str(target)))
            .order_by(model.id)
            .with_for_update()
        )
        for row in rows:
            terms = ServicePlanTerms.model_validate(row.terms)
            if target not in terms.squad_uuids:
                continue
            remaining = [str(group) for group in terms.squad_uuids if group != target]
            row.terms = {**row.terms, "squad_uuids": remaining}
            row.revision += 1
            if isinstance(row, ServicePlan):
                row.updated_at = datetime.now(UTC)
                row.updated_by = operation.actor_id
                if not remaining:
                    row.enabled = False
    # The panel has already detached this group, including from pending source scopes.
    pending = await session.scalars(
        select(ServiceConnection)
        .where(ServiceConnection.pending_squad_sources.is_not(None))
        .with_for_update()
    )
    for connection in pending:
        connection.pending_squad_sources = [
            [group for group in source if group != str(target)]
            for source in connection.pending_squad_sources or []
        ]
    # Keep ownership and holds for the replacement/reclaim workflow.
    await session.execute(
        update(DedicatedExit)
        .where(func.lower(DedicatedExit.squad_uuid) == str(target))
        .values(
            enabled=False,
            verified_at=None,
            reclaim_pending_since=None,
            revision=DedicatedExit.revision + 1,
        )
    )
