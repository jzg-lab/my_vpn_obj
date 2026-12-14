import { expect, test } from "@playwright/test";

import { installResources } from "./fixtures/resource-operations";

for (const width of [390, 1440]) {
  test(`plan lifecycle and quota review at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem("rw_minishop_demo_language", "zh-hans"));
    await page.goto(
      "/demo/runtime/admin/service-plans?plans_view=table&mock=services&theme_preview=dark"
    );
    const row = page.getByRole("row").filter({ hasText: "总流量演示套餐" });
    const dialog = page.getByRole("dialog");
    await row.getByRole("button", { name: "删除模板" }).click();
    await dialog.getByRole("button", { name: "删除模板" }).click();
    await expect(dialog.getByRole("alert")).toContainText("请使用归档");
    await dialog.getByRole("button", { name: "取消" }).click();
    await row.getByRole("button", { name: "编辑套餐" }).click();
    const extra = dialog.locator(".squads").getByRole("checkbox", { checked: false }).first();
    await extra.click();
    await dialog.getByRole("button", { name: "预览套餐变更影响" }).click();
    await expect(dialog).toContainText("添加节点组");
    await expect(dialog).toContainText("位客户");
    expect(await dialog.evaluate((n) => n.scrollWidth - n.clientWidth)).toBeLessThanOrEqual(2);
    await dialog.screenshot({
      animations: "disabled",
      path: info.outputPath(`plan-squads-${width}.png`),
    });
    await dialog.getByRole("button", { name: "保存" }).click();
    await expect(dialog).toHaveCount(0);
    await row.getByRole("button", { name: "编辑套餐" }).click();
    await dialog.getByLabel(/^额度/).first().fill("20");
    await dialog.getByLabel("额度调整原因", { exact: true }).fill("客户协商调整");
    await dialog.getByRole("button", { name: "预览额度影响" }).click();
    await expect(dialog.getByRole("heading", { name: "预览额度影响" })).toBeVisible();
    await expect(dialog).toContainText("位客户");
    await dialog.getByRole("button", { name: "保存" }).click();
    await expect(row).toContainText("20 GiB");
    await row.getByRole("button", { name: "归档", exact: true }).click();
    await dialog.screenshot({
      animations: "disabled",
      path: info.outputPath(`archive-${width}.png`),
    });
    expect(await dialog.evaluate((n) => n.scrollWidth - n.clientWidth)).toBeLessThanOrEqual(2);
    await dialog.getByRole("button", { name: "归档", exact: true }).click();
    await expect(row).toHaveCount(0);
    await page.getByRole("button", { name: "查看已归档" }).click();
    await row.getByRole("button", { name: "移出归档" }).click();
    await dialog.getByRole("button", { name: "移出归档" }).click();
    await page.getByRole("button", { name: "当前模板" }).click();
    await expect(row).toContainText("停售");
  });
  test(`expiry notice links to dated service cards at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date("2027-01-19T12:00:00Z"));
    await page.addInitScript(() => localStorage.setItem("rw_minishop_demo_language", "zh-hans"));
    await page.goto("/demo/runtime/app/?mock=services&theme_preview=dark");
    await expect(page.locator(".services-home")).toContainText("12 份套餐将在 7 天内到期");
    await page.getByRole("button", { name: "查看我的套餐", exact: true }).click();
    await expect(page.locator("[data-service-id]").first()).toContainText("即将到期");
  });
  for (const [kind, label] of [
    ["group", "删除节点组"],
    ["host", "删除线路"],
  ]) {
    test(`${kind} deletion shows impact at ${width}px`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(() => localStorage.setItem("rw_minishop_demo_language", "zh-hans"));
      if (kind === "group") await installResources(page, "zh-hans");
      await page.goto(
        `/demo/runtime/admin/node-resources?mock=services&theme_preview=dark&resources_kind=${kind}`
      );
      if (kind === "group") await page.getByRole("button", { name: "关系卡片" }).click();
      await page.locator("[data-resource-id] button").first().click();
      await page.getByRole("dialog").getByRole("button", { name: label, exact: true }).click();
      const dialog = page.getByRole("dialog", { name: label, exact: true });
      if (kind === "group") {
        await expect(dialog).toContainText("有 9 个账号使用这个组");
        await expect(dialog.getByRole("button", { name: "确认删除" })).toBeEnabled();
        await expect(dialog).not.toContainText("dry-run");
      } else {
        await expect(dialog).toContainText("请先处理直接关联的客户服务");
        await expect(dialog.getByRole("checkbox")).toBeDisabled();
      }
      expect(await dialog.evaluate((n) => n.scrollWidth - n.clientWidth)).toBeLessThanOrEqual(2);
      await dialog.screenshot({
        animations: "disabled",
        path: info.outputPath(`delete-${kind}-${width}.png`),
      });
      await page.keyboard.press("Escape");
      await expect(
        page.getByRole("dialog").getByRole("button", { name: label, exact: true })
      ).toBeFocused();
    });
  }
  test(`group deletion explicitly confirms profile restarts at ${width}px`, async ({ page }) => {
    const harness = await installResources(page, "zh-hans");
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/demo/runtime/admin/node-resources?mock=services&resources_kind=group`);
    await page.getByRole("button", { name: "关系卡片" }).click();
    await page.locator(`[data-delete-group="${harness.catalog.groups[1].id}"]`).click();
    const dialog = page.getByRole("dialog", { name: "删除节点组", exact: true });
    await expect(dialog.locator(".resource-preview-result")).toHaveCount(0);
    await dialog.locator("details[data-resource-evidence] > summary").click();
    await expect(dialog).toContainText(harness.catalog.nodes[0].id!);
    await dialog.locator("details[data-resource-evidence] > summary").click();
    const submit = dialog.locator(".resource-submit button").first();
    await expect(dialog).toContainText("可能重启");
    await expect(submit).toBeEnabled();
    expect(harness.writes()).toHaveLength(0);
    await submit.click();
    await expect.poll(() => harness.writes().length).toBe(1);
    expect(harness.writes()[0].body.change).toEqual({
      operation: "group_delete",
      target_id: harness.catalog.groups[1].id,
    });
    await expect(dialog).toContainText("正在删除节点组");
    const removed = harness.catalog.groups[1].id;
    harness.catalog.groups = harness.catalog.groups.filter((group) => group.id !== removed);
    harness.seed({ ...(await harness.row()), status: "succeeded" });
    await expect(dialog).toContainText("节点组已删除");
    await page.keyboard.press("Escape");
    await expect(page.locator(".console-resources")).toHaveAttribute("aria-busy", "false");
    await expect(page.locator(`[data-delete-group="${removed}"]`)).toHaveCount(0);
  });
  test(`connect navigation chooses the correct service at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem("rw_minishop_demo_language", "zh-hans"));
    await page.goto("/demo/runtime/services?mock=services&delivery=1&theme_preview=dark");
    await page.locator("[data-nav-level=primary]").filter({ hasText: "安装与连接" }).click();
    await expect(page.getByRole("heading", { name: "安装与连接" })).toBeVisible();
    const choice = page.getByRole("button", { name: /00000012/ });
    await choice.click();
    await expect(page.getByRole("textbox", { name: "导入订阅" })).toHaveValue(/12$/);
    await page.getByRole("button", { name: "切换套餐" }).click();
    await expect(page.getByRole("textbox", { name: "导入订阅" })).toHaveCount(0);
    await expect(choice).toBeFocused();
    await page.getByRole("button", { name: /00000013/ }).click();
    await expect(page.getByRole("textbox", { name: "导入订阅" })).toHaveValue(/13$/);
    await page.screenshot({
      animations: "disabled",
      path: info.outputPath(`connect-${width}.png`),
    });
    expect(
      await page.locator("body").evaluate((n) => n.scrollWidth - n.clientWidth)
    ).toBeLessThanOrEqual(2);
    await page.reload();
    await expect(page.getByRole("heading", { name: "安装与连接" })).toBeVisible();
  });
}
