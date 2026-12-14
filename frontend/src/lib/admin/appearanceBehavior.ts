// The independent-service site uses a fixed palette and has no checkout.
const settings = [
  {
    key: "admin-theme-effects",
    labelKey: "settings_field_webapp_admin_theme_effects_enabled_label",
    labelFallback: "Theme JavaScript for administrators",
    descriptionKey: "settings_field_webapp_admin_theme_effects_enabled_description",
    descriptionFallback:
      "Run consented theme effects for administrators in the Mini App, outside the admin panel.",
    field: "WEBAPP_ADMIN_THEME_EFFECTS_ENABLED",
    initial: false,
  },
  {
    key: "theme-mode",
    labelKey: "appearance_user_theme_mode_title",
    labelFallback: "User theme mode selection",
    descriptionKey: "appearance_user_theme_mode_sub",
    descriptionFallback: "Allow users to choose Auto, Light, or Dark within the current theme.",
    field: "WEBAPP_USER_THEME_MODE_ENABLED",
    initial: true,
  },
  {
    key: "compact-home",
    labelKey: "settings_field_webapp_compact_home_enabled_label",
    labelFallback: "Compact Home screen",
    descriptionKey: "settings_field_webapp_compact_home_enabled_description",
    descriptionFallback:
      "Combine subscription status, traffic usage, and balance into one compact summary card.",
    field: "WEBAPP_COMPACT_HOME_ENABLED",
    initial: false,
  },
  {
    key: "compact-login",
    labelKey: "settings_field_webapp_compact_login_enabled_label",
    labelFallback: "Compact login methods",
    descriptionKey: "settings_field_webapp_compact_login_enabled_description",
    descriptionFallback:
      "Show login methods as icons when more than one is available; individual methods can keep wide buttons.",
    field: "WEBAPP_COMPACT_LOGIN_ENABLED",
    initial: true,
  },
  {
    key: "addon-animation",
    labelKey: "settings_field_webapp_checkout_addon_value_animation_enabled_label",
    labelFallback: "Animate tariff parameter values",
    descriptionKey: "settings_field_webapp_checkout_addon_value_animation_enabled_description",
    descriptionFallback: "Animate numeric values while tariff parameters change in checkout.",
    field: "WEBAPP_CHECKOUT_ADDON_VALUE_ANIMATION_ENABLED",
    initial: true,
  },
  {
    key: "addon-expanded",
    labelKey: "settings_field_webapp_checkout_addon_editor_expanded_by_default_label",
    labelFallback: "Expand tariff parameters by default",
    descriptionKey: "settings_field_webapp_checkout_addon_editor_expanded_by_default_description",
    descriptionFallback: "Open the tariff parameter editor when checkout is shown.",
    field: "WEBAPP_CHECKOUT_ADDON_EDITOR_EXPANDED_BY_DEFAULT",
    initial: false,
  },
];

export function appearanceBehaviorSettings(
  independent: boolean,
  read: (key: string, initial: boolean) => boolean,
  change: (key: string, value: boolean) => void
) {
  return settings
    .filter((setting) => !independent || setting.key === "compact-login")
    .map(({ field, initial, ...setting }) => ({
      ...setting,
      enabled: read(field, initial),
      onChange: (value: boolean) => change(field, value),
    }));
}
