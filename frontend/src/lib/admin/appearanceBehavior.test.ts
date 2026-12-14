import { describe, expect, it, vi } from "vitest";
import { appearanceBehaviorSettings } from "./appearanceBehavior";

describe("appearance controls", () => {
  it("reads and saves only the compact login preference on a service site", () => {
    const read = vi.fn(() => true);
    const change = vi.fn();
    const controls = appearanceBehaviorSettings(true, read, change);
    expect(controls.map(({ key }) => key)).toEqual(["compact-login"]);
    expect(read).toHaveBeenCalledOnce();
    expect(read).toHaveBeenCalledWith("WEBAPP_COMPACT_LOGIN_ENABLED", true);
    controls[0].onChange(false);
    expect(change).toHaveBeenCalledWith("WEBAPP_COMPACT_LOGIN_ENABLED", false);
  });

  it("keeps the theme toggle and the checkout controls in storefront mode", () => {
    const change = vi.fn();
    const settings = appearanceBehaviorSettings(false, (_, initial) => initial, change);
    expect(settings).toHaveLength(6);
    settings.find(({ key }) => key === "theme-mode")?.onChange(false);
    expect(change).toHaveBeenCalledWith("WEBAPP_USER_THEME_MODE_ENABLED", false);
    settings.find(({ key }) => key === "addon-expanded")?.onChange(true);
    expect(change).toHaveBeenCalledWith("WEBAPP_CHECKOUT_ADDON_EDITOR_EXPANDED_BY_DEFAULT", true);
  });
});
