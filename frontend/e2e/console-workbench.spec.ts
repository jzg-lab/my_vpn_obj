import { test, expect } from "@playwright/test";

for (const width of [1440, 390, 320, 1024]) {
  test(`workbench routes at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 945 });
    await page.addInitScript(() => localStorage.setItem("rw_minishop_demo_language", "zh-hans"));
    await page.goto(
      "/demo/runtime/admin/console-overview?mock=services&theme_preview=dark&relations_demo=1"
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
    if (width < 1150) {
      await bar.getByRole("button", { name: /待回复工单/ }).click();
      await expect(home.locator("[data-console-metric=feedback]")).toBeFocused();
      await expect(home.locator("[data-console-metric=feedback]")).toBeInViewport();
    }
    const back = async () => {
      await page.goBack();
      await expect(home).toHaveAttribute("aria-busy", "false");
    };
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
