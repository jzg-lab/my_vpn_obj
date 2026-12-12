"""3.4.5 resource policy. Declarations can restrict requests, never authorize them."""

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.app.web.admin_console_resource_schemas import (
    ConsoleResourceCatalogOut,
    ConsoleResourcePreviewOut,
    ResourcePermissionOut,
)
from bot.services.panel_api_service import PanelApiService
from bot.services.panel_dry_run_api_service import PanelDryRunApiService
from config.settings import Settings
from db.resource_operation_models import ResourceOperation

# Remnawave 3.4.5 endpointDetails. Write and delete are distinct endpoints.
WRITE_SCOPES = {
    "host_update": "hosts:update",
    "host_create": "hosts:create",
    "host_delete": "hosts:delete",
    "group_create": "internal-squads:create",
    "group_inbounds": "internal-squads:update",
    "group_delete": "internal-squads:delete",
    "node_create": "nodes:create",
    "node_enable": "nodes:enable",
    "node_disable": "nodes:disable",
    "node_restart": "nodes:restart",
    "node_delete": "nodes:delete",
}
READ_SCOPES = {
    "hosts": "hosts:list",
    "groups": "internal-squads:list",
    "nodes": "nodes:list",
    "profiles": "config-profiles:list",
    "metadata": "system:metadata",
}


def resource_writes_enabled(panel: PanelApiService | None) -> bool:
    settings: object = getattr(panel, "settings", None)
    return (
        panel is not None
        and not isinstance(panel, PanelDryRunApiService)
        and isinstance(settings, Settings)
        and settings.panel_dry_run_enabled is False
    )


def resource_permission(panel: PanelApiService | None, operation: str) -> ResourcePermissionOut:
    scope = WRITE_SCOPES[operation]
    result = ResourcePermissionOut(operation=operation, scope=scope, status="unknown")
    if not resource_writes_enabled(panel):
        result.status = "dry_run"
    elif panel is not None and panel.settings.PANEL_RESOURCE_SCOPES is not None:
        allowed = {part.strip() for part in panel.settings.PANEL_RESOURCE_SCOPES.split(",")}
        resource = scope.split(":")[0]
        result.status = (
            "declared"
            if allowed.intersection({"*", f"{resource}:*", f"{resource}:write", scope})
            else "missing"
        )
    return result


def check_preview_access(result: ConsoleResourcePreviewOut, panel: PanelApiService | None) -> None:
    permission = resource_permission(panel, result.change.operation)
    if any(source.availability == "unsupported" for source in result.sources) or (
        result.observed_panel_version
        and result.observed_panel_version != result.reviewed_panel_version
    ):
        permission.status = "unsupported"
    result.permission = permission
    result.execution_available = result.coverage == "complete" and permission.status in {
        "unknown",
        "declared",
    }


def catalog_permissions(
    catalog: ConsoleResourceCatalogOut, panel: PanelApiService | None
) -> list[ResourcePermissionOut]:
    items = []
    for source in catalog.sources:
        if source.source not in READ_SCOPES:
            continue
        items.append(
            ResourcePermissionOut(
                operation=source.source,
                scope=READ_SCOPES[source.source],
                status="verified"
                if source.availability == "available"
                else "unsupported"
                if source.availability == "unsupported"
                else "unknown",
            )
        )
    for op in WRITE_SCOPES:
        permission = resource_permission(panel, op)
        if any(source.availability == "unsupported" for source in catalog.sources) or (
            catalog.observed_panel_version
            and catalog.observed_panel_version != catalog.reviewed_panel_version
        ):
            permission.status = "unsupported"
        items.append(permission)
    return items


async def add_last_receipts(
    session: AsyncSession, permissions: list[ResourcePermissionOut]
) -> None:
    """Query one result per operation, never exposing requests or resource IDs."""
    op = ResourceOperation
    ranked = (
        select(
            op.operation,
            op.attempted_at,
            op.error_code,
            op.attempts,
            func.row_number()
            .over(partition_by=op.operation, order_by=(op.attempted_at.desc(), op.id.desc()))
            .label("position"),
        )
        .where(op.attempted_at.is_not(None), op.operation.in_(WRITE_SCOPES.keys()))
        .subquery()
    )
    items = {p.operation: p for p in permissions}
    for row in await session.execute(select(ranked).where(ranked.c.position == 1)):
        item = items.get(row.operation)
        if item is None or not row.attempts:
            continue
        receipt = row.attempts[-1].get("receipt")
        # Rejected before transport (e.g. changed preview) is not a panel refusal.
        if receipt == "rejected" and row.error_code != "resource_write_rejected":
            continue
        item.last_attempt_at = row.attempted_at
        if receipt == "rejected":
            item.last_result = "rejected"
        elif receipt == "accepted":
            item.last_result = "accepted"
        else:
            item.last_result = "unknown"
