"""A shared plan edit changes live access while retaining purchase history."""

from uuid import UUID

import pytest

from db.dal.service_plan_impact import impact_signature, quota_impact
from db.dal.user_services_dal import ServiceConflict, activate_service, save_plan
from db.service_models import ServiceConnection, ServiceOrder, UserService
from tests.unit.test_service_changes import ServiceChangeTestCase
from tests.unit.test_user_services import sample_terms

A, B, C = (str(UUID(int=n)) for n in (1, 2, 3))


class PlanSquadTests(ServiceChangeTestCase):
    async def edit(
        self, groups: list[str], revision: int = 1, signature: str | None = None
    ) -> None:
        async with self.sessions.begin() as session:
            terms = sample_terms(squad_uuids=groups, name="Changed")
            rows = await quota_impact(session, self.plan.id, groups_only=groups)
            await save_plan(
                session,
                terms=terms,
                enabled=True,
                actor_id=1,
                expected_revision=revision,
                plan_id=self.plan.id,
                expected_impact=signature or impact_signature(rows, terms.quota_bytes, groups),
            )

    async def test_existing_and_new_services_follow_addition_and_removal(self) -> None:
        service, order, _ = await self.activate()
        panel, remote = await self.prepare(service, ready=True)
        await self.edit([A, B])
        connection = await self.sync(service, panel)
        assert not connection.sync_pending and connection.pending_squad_sources is None
        panel.update_user_details_on_panel.assert_awaited_once_with(
            connection.panel_user_uuid, {"activeInternalSquads": [A, B]}
        )
        async with self.sessions.begin() as session:
            new, _, _ = await activate_service(
                session,
                user_id=2,
                actor_id=1,
                plan_id=self.plan.id,
                expected_revision=2,
                idempotency_key="new",
            )
            assert new.terms["squad_uuids"] == [A, B]
        await self.edit([B], 2)
        await self.sync(service, panel)
        assert remote["activeInternalSquads"] == [B]
        assert remote["status"] == "ACTIVE"
        async with self.sessions() as session:
            for original in (service, new):
                current = await session.get(UserService, original.id)
                assert current and current.terms == {**original.terms, "squad_uuids": [B]}
                assert current.used_bytes == original.used_bytes
                assert current.expires_at.replace(tzinfo=None) == original.expires_at.replace(
                    tzinfo=None
                )
            saved = await session.get(ServiceOrder, order.id)
            assert saved and saved.snapshot == order.snapshot

    async def test_rechecks_preview_and_never_claims_unknown_groups(self) -> None:
        stale = impact_signature([], 10000, [A, B])
        service, _, _ = await self.activate()
        panel, remote = await self.prepare(service)
        with pytest.raises(ServiceConflict, match="quota_impact_changed"):
            await self.edit([A, B], signature=stale)
        await self.edit([A, B])
        remote["activeInternalSquads"] = [C]
        failed = await self.sync(service, panel)
        assert failed.sync_pending and failed.sync_error == "panel_identity_terms_mismatch"
        panel.update_user_details_on_panel.assert_not_awaited()
        remote["activeInternalSquads"] = [A]
        await self.edit([B], 2)
        confirmed = await self.sync(service, panel)
        assert confirmed.pending_squad_sources is None
        assert remote["activeInternalSquads"] == [B]
        assert remote["status"] == "DISABLED"

    async def test_timeout_after_patch_and_cancelled_service(self) -> None:
        service, _, _ = await self.activate()
        other, _, _ = await self.activate(user_id=2)
        panel, remote = await self.prepare(service, ready=True)
        async with self.sessions.begin() as session:
            saved = await session.get(UserService, other.id)
            assert saved
            saved.desired_status = "cancelled"
        await self.edit([B])
        panel.update_user_details_on_panel.side_effect = TimeoutError
        assert (await self.sync(service, panel)).sync_pending
        remote["activeInternalSquads"] = [B]
        confirmed = await self.sync(service, panel)
        assert not confirmed.sync_pending and confirmed.pending_squad_sources is None
        assert panel.update_user_details_on_panel.await_count == 1
        async with self.sessions() as session:
            saved = await session.get(UserService, other.id)
            connection = await session.get(ServiceConnection, other.id)
            assert saved and saved.terms == other.terms
            assert connection and connection.pending_squad_sources is None
