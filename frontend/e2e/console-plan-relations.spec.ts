import { test, expect } from "@playwright/test";
import { installResources } from "./fixtures/resource-operations";

for (const width of [1440, 390, 320]) {
  test(`plan and group navigation at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 940 });
    await page.addInitScript(() => localStorage.setItem("rw_minishop_demo_language", "zh-hans"));
    const capture = async (name: string) => {
      await page.screenshot({
        path: info.outputPath(`${name}-${width}.png`),
        animations: "disabled",
      });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width
      );
    };
    await page.goto(
      "/demo/runtime/admin/service-plans?mock=services&theme_preview=dark&relations_demo=1"
    );
    const row = page.locator("[data-plan-card]").filter({ hasText: "总流量演示套餐" });
    const shared = row.getByRole("link", { name: /Shared HK/ });
    const node = row.getByRole("link", { name: /HK inventory node/ });
    await expect(shared).toContainText("00000001");
    await expect(node).toBeVisible();
    const dedicated = page.locator("[data-plan-card]").filter({ hasText: "专用出口演示套餐" });
    await expect(dedicated).toContainText("demo");
    await expect(dedicated.getByRole("link")).toHaveCount(0);
    await capture("service-plans");
    await shared.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("100 GiB");
    await expect(dialog.getByRole("link", { name: /HK inventory node/ })).toBeVisible();
    await capture("group-detail");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.getByRole("button", { name: "关系卡片" }).click();
    const groups = page.locator("[data-resource-card]");
    await expect(groups).toHaveCount(2);
    await expect(groups.last()).toContainText("未关联当前模板");
    await capture("node-resources");
    await expect(groups.first().getByRole("link", { name: /HK inventory node/ })).toHaveAttribute(
      "href",
      /node_id=/
    );
    await page.getByRole("button", { name: "表格视图" }).click();
    await expect(page.getByRole("row").filter({ hasText: "总流量演示套餐" })).toHaveCount(1);
    await page.getByRole("button", { name: "关系卡片" }).click();
    await groups.first().getByRole("link", { name: "总流量演示套餐" }).click();
    await expect(row).toBeFocused();
    await node.click();
    const detail = page.getByRole("region", { name: "节点详情" });
    await expect(detail.getByRole("link", { name: "总流量演示套餐" })).toBeVisible();
    await detail.getByRole("button", { name: "返回节点列表" }).click();
    const card = page.locator("[data-node-card-id]").first();
    await expect(card.getByRole("link", { name: "总流量演示套餐" })).toBeVisible();
    await capture("node-demo");
    await card.getByRole("link", { name: /Shared HK/ }).click();
    await expect(dialog).toContainText("100 GiB");
    await page.goBack();
    await expect(card).toBeVisible();
  });
}

for (const width of [1440, 390, 320]) {
  test(`long group names and multiple nodes at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 940 });
    const fixture = await installResources(page, "zh-hans");
    const { catalog } = fixture;
    for (let i = 2; i <= 6; i++) {
      const id = `10000000-0000-0000-0000-00000000000${i}`;
      catalog.nodes.push({ ...catalog.nodes[0], id, name: `Hong Kong · ${i}` });
      catalog.profiles[0].node_ids.push(id);
    }
    await page.goto("/demo/runtime/admin/service-plans?mock=services&theme_preview=dark");
    const scope = page.locator(".scope").first();
    await expect(scope).toContainText(fixture.longName);
    await expect(scope.getByRole("link")).toHaveCount(4);
    await scope.locator("summary").press("Enter");
    await expect(scope.getByRole("link")).toHaveCount(7);
    await page.screenshot({
      path: info.outputPath(`expanded-${width}.png`),
      animations: "disabled",
    });
    expect(await scope.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await scope.getByRole("link", { name: /Hong Kong · 6/ }).click();
    await expect(page).toHaveURL(/node_id=10000000-0000-0000-0000-000000000006/);
    fixture.finish();
  });
}
