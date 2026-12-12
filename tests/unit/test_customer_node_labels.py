import tempfile
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock

from tests.unit.test_subscription_service_behavior import (
    _make_service,
    _make_settings,
    _tariffs_config_payload,
)


class CustomerNodeLabelsTests(IsolatedAsyncioTestCase):
    async def test_no_public_remark_never_exposes_admin_labels(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            settings = _make_settings(_tariffs_config_payload(), tmpdir)
            service = _make_service(settings)
            tariff = settings.tariffs_config.require("standard")
            service.panel_service.get_internal_squads = AsyncMock(
                return_value=[
                    {"uuid": "premium-squad", "name": "Private group", "inbounds": ["in-1"]}
                ]
            )
            service.panel_service.get_hosts = AsyncMock(
                return_value=[
                    {"inboundUuid": "in-1", "name": "Internal host", "remark": " "},
                    {"inboundUuid": "in-1", "remark": "Hidden", "isHidden": True},
                ]
            )
            service.panel_service.get_internal_squad_accessible_nodes = AsyncMock(
                return_value=[{"name": "Private node", "address": "192.0.2.1"}]
            )
            for _ in range(2):
                access = await service.premium_access_for_tariff(tariff)
                self.assertEqual(access["squad_uuids"], ["premium-squad"])
                self.assertEqual(access["node_labels"], [])
                self.assertEqual(access["squad_labels"], [])
            service.panel_service.get_internal_squad_accessible_nodes.assert_not_awaited()
