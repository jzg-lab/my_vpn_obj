from __future__ import annotations

from uuid import UUID

from aiohttp import web
from pydantic import ValidationError

from bot.app.web.admin_api_impl.auth import _require_admin_user_id
from bot.app.web.admin_api_impl.common import _error, _ok
from bot.app.web.admin_console_node_egress_schemas import (
    ConsoleEgressApplyOut,
    ConsoleEgressCapabilityOut,
    ConsoleEgressPreviewBody,
    ConsoleEgressPreviewOut,
    ConsoleEgressProbeOut,
    ConsoleEgressRouteBody,
    ConsoleEgressTokenBody,
)
from bot.app.web.context import get_settings
from bot.app.web.request_parsing import parse_body_or_400
from bot.app.web.route_contracts import (
    ADMIN_SECURITY,
    RouteContract,
    ok_envelope_for,
    register_contract,
)
from bot.services.admin_node_egress import (
    EgressExecutor,
    EgressProvisioningError,
    configured_manifest,
)


def _route(request: web.Request, node_uuid: UUID, inbound_uuid: UUID):
    manifest = configured_manifest(get_settings(request))
    route = manifest.find(node_uuid, inbound_uuid)
    if route is None:
        raise EgressProvisioningError("route_not_authorized")
    return route


def _failure_code(error: EgressProvisioningError) -> str:
    return (
        error.code
        if error.code
        in {
            "executor_not_provisioned",
            "executor_unavailable",
            "executor_invalid_response",
            "route_not_authorized",
        }
        else "executor_unavailable"
    )


async def admin_console_node_egress_capability_route(request: web.Request) -> web.Response:
    _require_admin_user_id(request)
    try:
        if set(request.query) != {"node_uuid", "inbound_uuid"} or any(
            len(request.query.getall(key, [])) != 1 for key in request.query
        ):
            raise ValueError
        body = ConsoleEgressRouteBody.model_validate(dict(request.query))
        _route(request, body.node_uuid, body.inbound_uuid)
        state, reason = "ready", "available"
    except EgressProvisioningError as exc:
        state, reason = "unavailable", _failure_code(exc)
        if reason == "executor_unavailable":
            reason = "executor_not_provisioned"
    except (ValidationError, ValueError):
        return _error(400, "invalid_egress_request")
    response = _ok(
        ConsoleEgressCapabilityOut(state=state, reason_code=reason).model_dump(mode="json")
    )
    response.headers["Cache-Control"] = "private, no-store"
    return response


async def admin_console_node_egress_preview_route(request: web.Request) -> web.Response:
    _require_admin_user_id(request)
    try:
        body = await parse_body_or_400(request, ConsoleEgressPreviewBody)
        route = _route(request, body.node_uuid, body.inbound_uuid)
        result = await EgressExecutor(route).request(
            "preview",
            {
                "host": body.host,
                "port": body.port,
                "username": body.username,
                "password": body.password,
            },
        )
        token = result.get("preview_token")
        changes = result.get("changes")
        if not isinstance(token, str) or not isinstance(changes, list):
            raise EgressProvisioningError("executor_invalid_response")
        output = ConsoleEgressPreviewOut(
            preview_token=token,
            executable=result.get("executable") is True,
            state="ready" if result.get("executable") is True else "unavailable",
            node_uuid=body.node_uuid,
            inbound_uuid=body.inbound_uuid,
            expected_exit_ip=route.expected_exit_ip,
            changes=changes,
        )
        response = _ok(output.model_dump(mode="json"))
    except EgressProvisioningError as exc:
        response = _error(503, _failure_code(exc))
    except (ValidationError, ValueError):
        response = _error(400, "invalid_egress_request")
    response.headers["Cache-Control"] = "private, no-store"
    return response


async def _token_action(request: web.Request, action: str) -> web.Response:
    _require_admin_user_id(request)
    try:
        body = await parse_body_or_400(request, ConsoleEgressTokenBody)
        route = _route(request, body.node_uuid, body.inbound_uuid)
        result = await EgressExecutor(route).request(action, {"preview_token": body.preview_token})
        response_model = ConsoleEgressProbeOut if action == "probe" else ConsoleEgressApplyOut
        response = _ok(response_model.model_validate(result).model_dump(mode="json"))
    except EgressProvisioningError as exc:
        response = _error(503, _failure_code(exc))
    except (ValidationError, ValueError):
        response = _error(400, "invalid_egress_request")
    response.headers["Cache-Control"] = "private, no-store"
    return response


async def admin_console_node_egress_probe_route(request: web.Request) -> web.Response:
    return await _token_action(request, "probe")


async def admin_console_node_egress_apply_route(request: web.Request) -> web.Response:
    return await _token_action(request, "apply")


def setup_admin_console_node_egress_routes(app: web.Application) -> None:
    for handler, response_model, request_model in (
        (admin_console_node_egress_capability_route, ConsoleEgressCapabilityOut, None),
        (
            admin_console_node_egress_preview_route,
            ConsoleEgressPreviewOut,
            ConsoleEgressPreviewBody,
        ),
        (admin_console_node_egress_probe_route, ConsoleEgressProbeOut, ConsoleEgressTokenBody),
        (admin_console_node_egress_apply_route, ConsoleEgressApplyOut, ConsoleEgressTokenBody),
    ):
        register_contract(
            handler.__name__,
            RouteContract(
                request_model=request_model,
                response_schema=ok_envelope_for(response_model),
                models=(response_model,),
                security=ADMIN_SECURITY,
            ),
        )
    app.router.add_get(
        "/api/admin/console/nodes/egress/capability", admin_console_node_egress_capability_route
    )
    app.router.add_post(
        "/api/admin/console/nodes/egress/preview", admin_console_node_egress_preview_route
    )
    app.router.add_post(
        "/api/admin/console/nodes/egress/probe", admin_console_node_egress_probe_route
    )
    app.router.add_post(
        "/api/admin/console/nodes/egress/apply", admin_console_node_egress_apply_route
    )
