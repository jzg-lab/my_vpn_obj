import { test, expect, type Locator } from "@playwright/test";

for (const width of [1440, 390, 320, 1024]) {
  test(`workbench routes at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 945 });
    await page.addInitScript(() => {
      localStorage.setItem("rw_minishop_demo_language", "zh-hans");
      localStorage.setItem("rw_webapp_theme_mode_v1", "dark");
    });
    await page.goto(
      "/demo/runtime/admin/console-overview?mock=services&relations_demo=1&delivery=1"
    );
    const home = page.locator(".console-overview");
    await expect(home).toHaveAttribute("aria-busy", "false");
    const capture = async (name: string) => {
      await page.screenshot({
        path: info.outputPath(`${name}-${width}.png`),
        animations: "disabled",
        fullPage: true,
      });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width
      );
    };
    const item = home.locator("[data-node-card-id]").first();
    await expect(item.getByRole("link", { name: "总流量演示套餐" })).toBeVisible();
    await capture("overview");
    const bar = home.locator(".overview-intro");
    const input = bar.getByRole("searchbox");
    const activateButton = bar.getByRole("button", { name: "开通或续期" });
    await expect(bar.getByRole("button", { name: "查关联" })).toBeVisible();
    expect(await activateButton.evaluate((el) => el.offsetHeight)).toBeLessThanOrEqual(44);
    const first = home.locator("[data-overview-todos]");
    await expect(first.locator("[data-signal]")).toHaveCount(4);
    await expect(first.locator("[data-signal=feedback]")).toBeInViewport();
    expect(
      await first.evaluate((el) => el.nextElementSibling?.classList.contains("summary-grid"))
    ).toBe(true);
    await first.locator("[data-signal=feedback]").click();
    await expect(home.locator("[data-console-metric=feedback]")).toBeFocused();
    await expect(home.locator("[data-console-metric=feedback]")).toBeInViewport();
    await home.locator("[data-console-summary=usage] button").click();
    await expect(home.locator("[data-console-metric=usage]")).toBeFocused();
    await expect(home.locator("[data-console-metric=usage]")).toBeInViewport();
    await first.getByRole("button", { name: "交付与同步健康" }).click();
    await expect(home.locator("[data-console-metric=health]")).toBeFocused();
    await expect(home.locator("[data-console-metric=health]")).toBeInViewport();
    const back = async () => {
      await page.goBack();
      await expect(home).toHaveAttribute("aria-busy", "false");
    };
    await first.locator("[data-signal=tasks]").click();
    await expect(page).toHaveURL(/needs_attention=true/);
    await back();
    await input.fill("910001");
    await bar.getByRole("button", { name: "服务", exact: true }).click();
    await expect(input).toHaveValue("");
    await bar.getByRole("button", { name: "客户", exact: true }).click();
    await expect(input).toHaveValue("910001");
    await activateButton.click();
    const activate = page.getByRole("dialog", { name: "选择要开通或续期的客户" });
    await expect(activate.getByRole("searchbox")).toHaveValue("910001");
    await expect(activate.locator(".picker-user")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(activate).toBeHidden();
    await input.press("Enter");
    const picker = page.getByRole("dialog", { name: "查看客户档案" });
    await expect(picker.getByRole("searchbox")).toHaveValue("910001");
    await expect(picker.locator(".admin-user-picker")).toHaveAttribute("aria-busy", "false");
    await capture("picker");
    for (const control of [
      picker.locator(".dialog-close-button"),
      picker.locator(".picker-user"),
    ]) {
      await expect(control).toBeInViewport({ ratio: 0.99 });
    }
    await expect(picker.locator(".picker-user")).toHaveCount(1);
    await picker.locator(".picker-user").click();
    await expect(page).toHaveURL(/admin\/users\/ms_[a-z0-9]+/);
    await expect(page.locator("[data-admin-action=back-from-user]")).toBeVisible();
    await back();
    await bar.getByRole("button", { name: "服务", exact: true }).click();
    await input.fill("套餐 1");
    await input.press("Enter");
    await expect(page.locator(".console-services .admin-list-toolbar input").first()).toHaveValue(
      "套餐 1"
    );
    await back();
    await bar.getByRole("button", { name: "节点", exact: true }).click();
    await input.fill("HK");
    await input.press("Enter");
    await expect(page).toHaveURL(/nodes_q=HK/);
    await expect(page.locator(".console-nodes [data-node-card-id]").first()).toBeVisible();
    await back();
    await home.getByRole("button", { name: "7 天内到期", exact: true }).click();
    await expect(page).toHaveURL(/status=expiring/);
    await expect(page).toHaveURL(/sort=expires_asc/);
    await back();
    await home.getByRole("button", { name: "同步异常", exact: true }).click();
    await expect(page).toHaveURL(/status=sync_error/);
    await back();
    await item.getByRole("link", { name: /Shared HK/ }).click();
    await expect(page.getByRole("dialog")).toContainText("总流量演示套餐");
    await back();
    await item.getByRole("link", { name: "总流量演示套餐" }).click();
    await expect(
      page.locator("[data-plan-card]").filter({ hasText: "总流量演示套餐" })
    ).toBeFocused();
    await back();
    await home.getByRole("button", { name: /节点组.*成员/ }).click();
    await expect(page.locator(".resource-topology [data-resource-id]").first()).toContainText(
      "Shared HK"
    );
  });
}

async function themeColors(surface: Locator) {
  return surface.evaluate((element) => {
    const style = getComputedStyle(element);
    return ["--bg", "--panel", "--text", "--accent", "--rail-bg", "--success-soft"].map((key) =>
      style.getPropertyValue(key).trim()
    );
  });
}

for (const width of [1440, 390]) {
  test(`customer and admin share a theme when returning, refreshing and changing system colors at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 880 });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/demo/runtime/settings?mock=services&default_language=zh-hans");
    const customer = page.locator(".phone-screen.service-theme");
    const admin = page.locator(".admin-screen-wrap.service-theme");
    const home = admin.locator(".console-overview");
    const enter = page.locator(
      width < 800 ? '[data-webapp-action="open-admin-panel"]' : ".rail-admin-entry"
    );
    const sidebar = admin.locator(".admin-sidebar");
    const theme = page.getByRole("button", { name: "主题模式" });
    const choose = async (label: string) => {
      await theme.click();
      await page.getByRole("option", { name: label, exact: true }).click();
      await expect(theme).toContainText(label);
    };
    const openNav = async () => {
      if (width < 1024) await admin.locator(".admin-mobile-toggle").click();
      await expect(sidebar).toBeInViewport();
    };
    const leave = async () => {
      await openNav();
      await sidebar.getByRole("button", { name: "退出", exact: true }).click();
      await expect(enter).toBeVisible();
    };
    await expect(customer).toHaveCSS("color-scheme", "light");
    const light = await themeColors(customer);
    await choose("深色");
    await expect(customer).toHaveCSS("color-scheme", "dark");
    const dark = await themeColors(customer);
    const darkBackground = await customer.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(dark).not.toEqual(light);
    await enter.click();
    await expect(home).toHaveAttribute("aria-busy", "false");
    await expect(admin).toHaveCSS("background-color", darkBackground);
    expect(await themeColors(admin)).toEqual(dark);
    await home.getByRole("button", { name: "开通或续期" }).click();
    const dialog = page.getByRole("dialog").locator(".admin-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS("color-scheme", "dark");
    expect(await themeColors(dialog)).toEqual(dark);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await openNav();
    expect(await themeColors(sidebar)).toEqual(dark);
    await sidebar.getByRole("button", { name: "语言", exact: true }).click();
    const list = page.getByRole("listbox");
    await expect(list).toBeVisible();
    await expect(list).toHaveCSS("color-scheme", "dark");
    expect(await themeColors(list)).toEqual(dark);
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
    await sidebar.locator(".nav-customers").click();
    await expect(admin.locator('[data-admin-active-section="users"]')).toBeVisible();
    const switcher = admin.locator(".customer-toolbar .admin-view-switch").first();
    await expect(switcher).toBeVisible();
    await expect(switcher).toHaveCSS("background-color", "rgb(29, 43, 46)");
    await leave();
    expect(await themeColors(customer)).toEqual(dark);
    await enter.click();
    await expect(home).toBeVisible();
    await page.reload();
    await expect(home).toBeVisible();
    await expect(admin).toHaveCSS("color-scheme", "dark");
    await leave();
    await choose("浅色");
    await enter.click();
    await expect(home).toBeVisible();
    expect(await themeColors(admin)).toEqual(light);
    await leave();
    await choose("跟随系统");
    await expect(customer).toHaveCSS("color-scheme", "dark");
    await enter.click();
    await expect(home).toBeVisible();
    await expect(admin).toHaveCSS("color-scheme", "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await expect(admin).toHaveCSS("color-scheme", "light");
    expect(await themeColors(admin)).toEqual(light);
  });
}
