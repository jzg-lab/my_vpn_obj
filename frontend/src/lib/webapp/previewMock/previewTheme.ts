import type { PreviewThemesCatalog } from "./types";
export function applyPreviewThemeToCatalog(
  catalog: PreviewThemesCatalog | null | undefined,
  themeKey: string,
  variant: string | null
): void {
  if (!catalog) return;
  catalog.default_theme = themeKey;
  for (const theme of catalog.themes || []) {
    const isDefaultTheme = theme.key === themeKey;
    theme.default = isDefaultTheme;
    if (isDefaultTheme && variant && theme.variants?.[variant]) {
      theme.active_variant = variant;
      theme.tokens = {
        ...(theme.tokens || {}),
        ...(theme.variants[variant] || {}),
      };
    }
  }
}
