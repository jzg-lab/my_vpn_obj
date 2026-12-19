"""Append-only core migration chain, assembled from the chain modules."""

from .chain_0001_0021 import CHAIN_0001_0021
from .chain_0022_0041 import CHAIN_0022_0041
from .chain_0046_0060 import CHAIN_0046_0060
from .chain_0056_0070 import CHAIN_0056_0070
from .chain_0069_0083 import CHAIN_0069_0083
from .chain_0075_period_days import CHAIN_0075_PERIOD_DAYS
from .chain_0076_tariff_squad_sync import CHAIN_0076_TARIFF_SQUAD_SYNC
from .chain_0077_subscription_gifts import CHAIN_0077_SUBSCRIPTION_GIFTS
from .chain_0078_gift_entitlements import CHAIN_0078_GIFT_ENTITLEMENTS
from .chain_0084_gift_refunds import CHAIN_0084_GIFT_REFUNDS
from .chain_0085_user_notification_preferences import CHAIN_0085_USER_NOTIFICATION_PREFERENCES
from .chain_0086_panel_tariff_tag import CHAIN_0086_PANEL_TARIFF_TAG
from .chain_0087_wata_subscriptions import CHAIN_0087_WATA_SUBSCRIPTIONS
from .chain_0088_install_share_binding import CHAIN_0088_INSTALL_SHARE_BINDING
from .chain_0089_plugin_owned_codes import CHAIN_0089_PLUGIN_OWNED_CODES
from .chain_0090_extensions import CHAIN_0090_EXTENSIONS
from .chain_0091_account_identity import CHAIN_0091_ACCOUNT_IDENTITY
from .chain_0092_user_id_sequence import CHAIN_0092_USER_ID_SEQUENCE
from .chain_0093_panel_origin import CHAIN_0093_PANEL_ORIGIN
from .chain_0094_referral_accruals import CHAIN_0094_REFERRAL_ACCRUALS
from .chain_0095_access_rotations import CHAIN_0095_ACCESS_ROTATIONS
from .chain_0096_advertiser_campaign_fields import CHAIN_0096_ADVERTISER_CAMPAIGN_FIELDS
from .chain_0096_user_device_names import CHAIN_0096_USER_DEVICE_NAMES
from .chain_0097_advertising_evidence import CHAIN_0097_ADVERTISING_EVIDENCE
from .chain_0098_topup_period_lifetime import CHAIN_0098_TOPUP_PERIOD_LIFETIME
from .chain_0099_regular_topup_accounting import CHAIN_0099_REGULAR_TOPUP_ACCOUNTING
from .chain_0100_subscription_notification_periods import (
    CHAIN_0100_SUBSCRIPTION_NOTIFICATION_PERIODS,
)
from .chain_0101_qr_login_requests import CHAIN_0101_QR_LOGIN_REQUESTS
from .chain_0102_balance_auto_renew import CHAIN_0102_BALANCE_AUTO_RENEW
from .chain_0103_promo_activation_merge_history import CHAIN_0103_PROMO_ACTIVATION_MERGE_HISTORY
from .chain_0104_gift_referral_qualification import CHAIN_0104_GIFT_REFERRAL_QUALIFICATION
from .chain_0105_provider_mandates import CHAIN_0105_PROVIDER_MANDATES
from .chain_0106_support_connector import CHAIN_0106_SUPPORT_CONNECTOR
from .chain_0107_user_services import CHAIN_0107_USER_SERVICES
from .chain_0108_service_account_history import CHAIN_0108_SERVICE_ACCOUNT_HISTORY
from .chain_0109_account_access_sync import CHAIN_0109_ACCOUNT_ACCESS_SYNC
from .chain_0110_service_provisioning import CHAIN_0110_SERVICE_PROVISIONING
from .chain_0111_service_changes import CHAIN_0111_SERVICE_CHANGES
from .chain_0112_service_usage import CHAIN_0112_SERVICE_USAGE
from .chain_0113_service_entitlements import CHAIN_0113_SERVICE_ENTITLEMENTS
from .chain_0114_service_delivery import CHAIN_0114_SERVICE_DELIVERY
from .chain_0115_service_revocation_evidence import CHAIN_0115_SERVICE_REVOCATION_EVIDENCE
from .chain_0116_service_operation_executions import CHAIN_0116_SERVICE_OPERATION_EXECUTIONS
from .chain_0117_exit_replacement import CHAIN_0117_EXIT_REPLACEMENT
from .chain_0118_resource_operations import CHAIN_0118_RESOURCE_OPERATIONS
from .chain_0119_account_operations import CHAIN_0119_ACCOUNT_OPERATIONS
from .chain_0120_node_assets import CHAIN_0120_NODE_ASSETS
from .chain_0121_node_speed_samples import CHAIN_0121_NODE_SPEED_SAMPLES
from .chain_0122_node_metadata import CHAIN_0122_NODE_METADATA
from .chain_0123_node_country_override import CHAIN_0123_NODE_COUNTRY_OVERRIDE
from .chain_0124_node_country_lookup_ip import CHAIN_0124_NODE_COUNTRY_LOOKUP_IP
from .chain_0125_service_weekly_traffic import CHAIN_0125_SERVICE_WEEKLY_TRAFFIC
from .chain_0126_service_plan_archive import CHAIN_0126_SERVICE_PLAN_ARCHIVE
from .chain_0127_plan_squads import CHAIN_0127_PLAN_SQUADS
from .chain_0128_line_exit_notes import CHAIN_0128_LINE_EXIT_NOTES
from .chain_0129_service_deletion import CHAIN_0129_SERVICE_DELETION
from .engine import Migration

MIGRATIONS: list[Migration] = [
    *CHAIN_0001_0021,
    *CHAIN_0022_0041,
    *CHAIN_0046_0060,
    *CHAIN_0056_0070,
    *CHAIN_0069_0083,
    *CHAIN_0075_PERIOD_DAYS,
    *CHAIN_0076_TARIFF_SQUAD_SYNC,
    *CHAIN_0077_SUBSCRIPTION_GIFTS,
    *CHAIN_0078_GIFT_ENTITLEMENTS,
    *CHAIN_0084_GIFT_REFUNDS,
    *CHAIN_0085_USER_NOTIFICATION_PREFERENCES,
    *CHAIN_0086_PANEL_TARIFF_TAG,
    *CHAIN_0087_WATA_SUBSCRIPTIONS,
    *CHAIN_0088_INSTALL_SHARE_BINDING,
    *CHAIN_0089_PLUGIN_OWNED_CODES,
    *CHAIN_0090_EXTENSIONS,
    *CHAIN_0091_ACCOUNT_IDENTITY,
    *CHAIN_0092_USER_ID_SEQUENCE,
    *CHAIN_0093_PANEL_ORIGIN,
    *CHAIN_0094_REFERRAL_ACCRUALS,
    *CHAIN_0095_ACCESS_ROTATIONS,
    *CHAIN_0096_USER_DEVICE_NAMES,
    *CHAIN_0096_ADVERTISER_CAMPAIGN_FIELDS,
    *CHAIN_0097_ADVERTISING_EVIDENCE,
    *CHAIN_0098_TOPUP_PERIOD_LIFETIME,
    *CHAIN_0099_REGULAR_TOPUP_ACCOUNTING,
    *CHAIN_0100_SUBSCRIPTION_NOTIFICATION_PERIODS,
    *CHAIN_0101_QR_LOGIN_REQUESTS,
    *CHAIN_0102_BALANCE_AUTO_RENEW,
    *CHAIN_0103_PROMO_ACTIVATION_MERGE_HISTORY,
    *CHAIN_0104_GIFT_REFERRAL_QUALIFICATION,
    *CHAIN_0105_PROVIDER_MANDATES,
    *CHAIN_0106_SUPPORT_CONNECTOR,
    *CHAIN_0107_USER_SERVICES,
    *CHAIN_0108_SERVICE_ACCOUNT_HISTORY,
    *CHAIN_0109_ACCOUNT_ACCESS_SYNC,
    *CHAIN_0110_SERVICE_PROVISIONING,
    *CHAIN_0111_SERVICE_CHANGES,
    *CHAIN_0112_SERVICE_USAGE,
    *CHAIN_0113_SERVICE_ENTITLEMENTS,
    *CHAIN_0114_SERVICE_DELIVERY,
    *CHAIN_0115_SERVICE_REVOCATION_EVIDENCE,
    *CHAIN_0116_SERVICE_OPERATION_EXECUTIONS,
    *CHAIN_0117_EXIT_REPLACEMENT,
    *CHAIN_0118_RESOURCE_OPERATIONS,
    *CHAIN_0119_ACCOUNT_OPERATIONS,
    *CHAIN_0120_NODE_ASSETS,
    *CHAIN_0121_NODE_SPEED_SAMPLES,
    *CHAIN_0122_NODE_METADATA,
    *CHAIN_0123_NODE_COUNTRY_OVERRIDE,
    *CHAIN_0124_NODE_COUNTRY_LOOKUP_IP,
    *CHAIN_0125_SERVICE_WEEKLY_TRAFFIC,
    *CHAIN_0126_SERVICE_PLAN_ARCHIVE,
    *CHAIN_0127_PLAN_SQUADS,
    *CHAIN_0128_LINE_EXIT_NOTES,
    *CHAIN_0129_SERVICE_DELETION,
]
