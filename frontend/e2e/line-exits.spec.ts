import { expect, test } from "@playwright/test";

for (const width of [1440, 390]) {
  test(`Line exit notes and configured services at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 960 });
    await page.goto("/demo/runtime/settings?mock=services&theme_preview=dark");
    await page.locator(".language-select-trigger:not(.theme-select-trigger)").click();
    await page.getByRole("option", { name: /简体中文/ }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-hans");
    await page.goto("/demo/runtime/admin/dedicated-exits?mock=services&theme_preview=dark");
    const lines = page.getByRole("region", { name: "线路出口" });
    const row = lines.locator("[data-exit-line]").first();
    await expect(row).toContainText("Shared HK");
    await expect(row).toContainText("未记录");
    await row.locator("summary").click();
    await expect(row.locator("details")).toContainText("1 人 · 2 份服务");
    await expect(row.locator("details")).toContainText("总流量演示套餐");
    await row.getByRole("button", { name: "记录出口" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("出口 IP 地址").fill("203.0.113.15");
    await dialog.getByRole("button", { name: "网络类型" }).click();
    await expect(page.getByRole("option", { name: "住宅 IP" })).toBeVisible();
    await page.screenshot({ path: info.outputPath("menu.png"), animations: "disabled" });
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    for (const [field, item] of [
      ["网络类型", "住宅 IP"],
      ["用途", "个人使用"],
    ]) {
      await dialog.getByRole("button", { name: field }).click();
      await page.getByRole("option", { name: item }).click();
    }
    await dialog.getByRole("button", { name: "保存" }).click();
    await expect(row).toContainText("203.0.113.15");
    await lines.getByRole("button", { name: "刷新线路" }).click();
    await expect(row).toContainText("个人使用");
    await expect(row).toContainText("住宅 IP");
    const inventory = page.locator(".exits");
    await expect(inventory.locator(".dedicated-exit-card")).toHaveCount(1);
    await inventory.getByRole("button", { name: "列表", exact: true }).click();
    await expect(inventory.locator("tbody tr")).toHaveCount(1);
    await expect(page.locator(".exits .admin-pagination-summary")).toHaveCount(0);
    await row.locator("summary").click();
    await page.screenshot({ path: info.outputPath("exits.png") });
    expect(await lines.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(2);
    await lines.getByRole("textbox").fill("missing");
    await expect(lines).toContainText("没有匹配");
    await lines.getByRole("textbox").fill("203.0.113");
    await row.getByRole("button", { name: "编辑记录" }).click();
    await expect(dialog.getByLabel("出口 IP 地址")).toHaveValue("203.0.113.15");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });
}
