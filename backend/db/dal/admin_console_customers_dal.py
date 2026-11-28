"""One local aggregate query for the accounts on the current customer page."""

from datetime import datetime, timedelta

from sqlalchemy import and_, case, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from config.service_periods import as_utc
from db.dal.admin_console_services_dal import (
    business_status,
    cycle_pending,
    service_query,
    sync_error,
)
from db.service_models import ServiceConnection, UserService

_BUSINESS_STATES = (
    "active",
    "pending",
    "paused",
    "cancelled",
    "expired",
    "exhausted",
    "account_banned",
)
_COUNTERS = (
    "total",
    "sync_error",
    "sync_pending",
    "cycle_pending",
    "sync_unobserved",
    "usage_unobserved",
)
_TIMESTAMPS = (
    "oldest_sync_confirmed_at",
    "latest_sync_confirmed_at",
    "oldest_usage_sync_at",
    "latest_usage_sync_at",
)


def weekly_bytes(now: datetime) -> ColumnElement[int]:
    midnight = as_utc(now).replace(hour=0, minute=0, second=0, microsecond=0)
    observed = case(
        (
            and_(
                ServiceConnection.weekly_checked_at >= max(midnight, now - timedelta(hours=1)),
                ServiceConnection.weekly_identity == ServiceConnection.panel_user_uuid,
            ),
            ServiceConnection.weekly_bytes,
        ),
    )
    total = func.sum(observed)
    return case(
        (and_(func.count(observed) == func.count(UserService.id), total <= 2**53 - 1), total)
    )


async def summaries_for_customers(
    session: AsyncSession, user_ids: list[int], *, now: datetime
) -> dict[int, dict[str, object]]:
    if not user_ids:
        return {}
    user_ids = list(dict.fromkeys(user_ids))
    state = business_status(now)
    remaining = UserService.quota_bytes - UserService.used_bytes
    ranked = (
        service_query()
        .with_only_columns(
            UserService.user_id,
            UserService.terms["name"].as_string().label("name"),
            remaining.label("remaining"),
            func.row_number()
            .over(partition_by=UserService.user_id, order_by=(remaining, UserService.id))
            .label("position"),
        )
        .where(
            UserService.user_id.in_(user_ids),
            state.in_(("active", "exhausted")),
            UserService.last_usage_sync_at.is_not(None),
            ServiceConnection.usage_error.is_(None),
            ~cycle_pending(now),
        )
        .subquery()
    )
    statement = (
        service_query()
        .with_only_columns(
            UserService.user_id,
            func.count(UserService.id).label("total"),
            func.max(ranked.c.name).label("remaining_plan"),
            func.max(ranked.c.remaining).label("remaining_bytes"),
            weekly_bytes(now).label("weekly_bytes"),
            *(
                func.count(UserService.id).filter(state == value).label(f"status_{value}")
                for value in _BUSINESS_STATES
            ),
            func.count(UserService.id).filter(sync_error()).label("sync_error"),
            func.count(UserService.id)
            .filter(ServiceConnection.sync_pending.is_(True))
            .label("sync_pending"),
            func.count(UserService.id).filter(cycle_pending(now)).label("cycle_pending"),
            func.count(UserService.id)
            .filter(ServiceConnection.sync_confirmed_at.is_(None))
            .label("sync_unobserved"),
            func.count(UserService.id)
            .filter(UserService.last_usage_sync_at.is_(None))
            .label("usage_unobserved"),
            func.min(ServiceConnection.sync_confirmed_at).label("oldest_sync_confirmed_at"),
            func.max(ServiceConnection.sync_confirmed_at).label("latest_sync_confirmed_at"),
            func.min(UserService.last_usage_sync_at).label("oldest_usage_sync_at"),
            func.max(UserService.last_usage_sync_at).label("latest_usage_sync_at"),
        )
        .outerjoin(ranked, and_(ranked.c.user_id == UserService.user_id, ranked.c.position == 1))
        .where(UserService.user_id.in_(user_ids))
        .group_by(UserService.user_id)
    )
    rows = (await session.execute(statement)).mappings().all()
    summaries: dict[int, dict[str, object]] = {
        user_id: {
            "weekly_bytes": 0,
            **dict.fromkeys(_COUNTERS, 0),
            **dict.fromkeys(_TIMESTAMPS),
            "by_status": dict.fromkeys(_BUSINESS_STATES, 0),
            "observed_at": now,
        }
        for user_id in user_ids
    }
    for row in rows:
        summaries[int(row["user_id"])] = {
            "remaining_plan": row["remaining_plan"],
            "remaining_bytes": max(0, row["remaining_bytes"])
            if row["remaining_bytes"] is not None
            else None,
            "weekly_bytes": int(row["weekly_bytes"]) if row["weekly_bytes"] is not None else None,
            **{key: int(row[key]) for key in _COUNTERS},
            **{key: as_utc(row[key]) if row[key] is not None else None for key in _TIMESTAMPS},
            "by_status": {value: int(row[f"status_{value}"]) for value in _BUSINESS_STATES},
            "observed_at": now,
        }
    return summaries
