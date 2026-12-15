// Pure theme-derivation slice extracted from App.svelte (T2 decompose-then-type).
// Mirrors the former theme reactive blocks 1:1 so behaviour is identical; the
// shell binds the returned view and re-runs computeThemeView when its inputs change.
import {
  findThemeEntry,
  materializeThemeEntry,
  materializeThemesCatalog,
  resolveEffectiveThemeKey,
  themeCssHref,
  themeEntryToInlineStyle,
  themeHomeElementVisibility,
  themeReferralBonusListMode,
  themeRootClass,
} from "./themeStyle";
import type { HomeElementVisibility, ReferralBonusListMode } from "./themeStyle";
import {
  resolveThemePreference,
  THEME_PREFERENCE_DEFAULT,
  THEME_PREFERENCE_LIGHT,
} from "./themePreference.js";

type ThemeData = Record<string, unknown>;
type ThemeTokens = ThemeData & {
  color_scheme?: string;
  bg?: string;
};
type ThemeEntry =
  | (ThemeData & {
      key?: string;
      use_in_admin?: unknown;
      tokens?: ThemeTokens | null;
    })
  | null;

export interface ThemeView {
  themesCatalog: ThemeData;
  userThemeModeEnabled: boolean;
  resolvedThemeKey: string;
  /** Key currently forced through `?theme_preview=` (empty when not previewing). */
  previewThemeKey: string;
  effectiveThemeEntry: ThemeEntry;
  shellStyle: string;
  shellToneClass: string;
  shellThemeClass: string;
  shellThemeCssHref: string | null;
  toastTheme: "dark" | "light";
  referralBonusListMode: ReferralBonusListMode;
  homeElementVisibility: HomeElementVisibility;
}

export interface ThemeViewInput {
  independentServices?: boolean;
  themePreviewDraft: ThemeData | null;
  themePreviewKey: string | null;
  data: ThemeData | null;
  user: ThemeData;
  screen: string;
  cfgThemesCatalog: ThemeData | null | undefined;
  primaryColor: string | undefined;
  themePreference?: string | null;
  systemColorScheme?: string | null;
  userThemeModeEnabled?: boolean | null;
}

export function computeThemeView({
  independentServices = false,
  themePreviewDraft,
  themePreviewKey,
  data,
  user,
  screen,
  cfgThemesCatalog,
  primaryColor,
  themePreference = "",
  systemColorScheme = "",
  userThemeModeEnabled = true,
}: ThemeViewInput): ThemeView {
  const selectedThemePreference =
    themePreference || (independentServices ? THEME_PREFERENCE_LIGHT : THEME_PREFERENCE_DEFAULT);
  // Keep the service theme family fixed; customer preference only selects its color variant.
  if (independentServices) {
    const colorPreference = screen === "admin" ? THEME_PREFERENCE_LIGHT : selectedThemePreference;
    const lightTokens = { color_scheme: "light" };
    const darkTokens = { color_scheme: "dark" };
    const serviceTheme = {
      key: "service",
      active_variant: "light",
      tokens: lightTokens,
      variants: { light: lightTokens, dark: darkTokens },
    };
    const themesCatalog = { default_theme: serviceTheme.key, themes: [serviceTheme] };
    const preference = resolveThemePreference({
      catalog: themesCatalog,
      preference: colorPreference,
      systemScheme: systemColorScheme,
    });
    const colorScheme = preference.variant || "light";
    const tokens = colorScheme === "dark" ? darkTokens : lightTokens;
    const entry = { ...serviceTheme, active_variant: colorScheme, tokens };
    return {
      themesCatalog,
      userThemeModeEnabled: true,
      resolvedThemeKey: entry.key,
      previewThemeKey: "",
      effectiveThemeEntry: entry,
      shellStyle: "",
      shellToneClass: colorScheme === "light" ? "theme-light" : "theme-dark",
      shellThemeClass: `service-palette theme-variant-${colorScheme}`,
      shellThemeCssHref: null,
      toastTheme: colorScheme,
      referralBonusListMode: themeReferralBonusListMode(tokens),
      homeElementVisibility: themeHomeElementVisibility(tokens),
    };
  }
  const previewThemeAllowed = Boolean(data?.user && user?.is_admin && themePreviewKey);
  const rawThemesCatalog = (previewThemeAllowed ? themePreviewDraft?.catalog : null) ||
    data?.themes_catalog ||
    cfgThemesCatalog || { default_theme: "dark", themes: [] };
  const themesCatalog = materializeThemesCatalog(rawThemesCatalog);
  const previewThemeEntry: ThemeEntry = previewThemeAllowed
    ? themePreviewKey === "light"
      ? materializeThemeEntry(findThemeEntry(themesCatalog, "dark"), "light") ||
        findThemeEntry(themesCatalog, "light")
      : findThemeEntry(themesCatalog, themePreviewKey)
    : null;
  const userTheme = userThemeModeEnabled
    ? resolveThemePreference({
        catalog: themesCatalog,
        preference: selectedThemePreference,
        systemScheme: systemColorScheme,
      })
    : { key: "", variant: "" };
  const userThemeSource = userTheme.key ? findThemeEntry(themesCatalog, userTheme.key) : null;
  const userThemeEntry: ThemeEntry = userThemeSource
    ? materializeThemeEntry(userThemeSource, userTheme.variant || null)
    : null;
  const resolvedThemeKey =
    previewThemeEntry?.key || userThemeEntry?.key || resolveEffectiveThemeKey(themesCatalog);
  const activeThemeEntry: ThemeEntry =
    previewThemeEntry || userThemeEntry || findThemeEntry(themesCatalog, resolvedThemeKey);
  const darkThemeEntry: ThemeEntry = findThemeEntry(themesCatalog, "dark");
  const adminFallbackTheme = darkThemeEntry
    ? resolveThemePreference({
        catalog: { ...themesCatalog, default_theme: darkThemeEntry.key },
        preference: selectedThemePreference,
        systemScheme: systemColorScheme,
      })
    : { key: "", variant: "" };
  const adminFallbackEntry = materializeThemeEntry(
    darkThemeEntry,
    adminFallbackTheme.variant || null
  );
  const effectiveThemeEntry: ThemeEntry =
    screen === "admin" && activeThemeEntry?.use_in_admin === false
      ? adminFallbackEntry || activeThemeEntry
      : activeThemeEntry;
  const tokens = (effectiveThemeEntry?.tokens as ThemeTokens | undefined) || {};
  const colorScheme = tokens.color_scheme === "light" ? "light" : "dark";
  return {
    themesCatalog,
    userThemeModeEnabled: Boolean(userThemeModeEnabled),
    resolvedThemeKey,
    previewThemeKey: previewThemeEntry?.key || "",
    effectiveThemeEntry,
    shellStyle: themeEntryToInlineStyle(effectiveThemeEntry, primaryColor),
    shellToneClass: colorScheme === "light" ? "theme-light" : "theme-dark",
    shellThemeClass: themeRootClass(effectiveThemeEntry),
    shellThemeCssHref: themeCssHref(effectiveThemeEntry),
    toastTheme: colorScheme,
    referralBonusListMode: themeReferralBonusListMode(tokens),
    homeElementVisibility: themeHomeElementVisibility(tokens),
  };
}
