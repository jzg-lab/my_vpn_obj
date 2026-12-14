import { expect, test } from "@playwright/test";

for (const width of [1440, 390]) {
  test(`Inspect a line, find its customer, template and exit at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 920 });
    await page.addInitScript(() => localStorage.setItem("rw_minishop_demo_language", "zh-hans"));
    await page.goto("/demo/runtime/admin/dedicated-exits?mock=services&theme_preview=dark");
    await page.locator('[data-links-for="host"]').first().click();
    const dialog = page.getByRole("dialog", { name: "用户、套餐与线路" });
    await expect(dialog).toContainText("1 人 · 2 份服务");
    await expect(dialog).toContainText("Shared HK");
    await expect(dialog).toContainText("未记录");
    await expect(dialog).not.toContainText("0000-0000");
    await page.screenshot({ path: info.outputPath("line.png"), animations: "disabled" });
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(2);
    await dialog.locator(".entity button").first().click();
    await expect(dialog.getByText("管理这份套餐", { exact: false })).toBeVisible();
    await dialog.getByRole("button", { name: "Demo", exact: true }).click();
    await expect(dialog).toContainText("用户名下的套餐");
    await dialog.getByRole("button", { name: "返回上一步" }).click();
    await dialog.getByRole("button", { name: "Shared HK" }).click();
    await expect(dialog).toContainText("管理节点组");
    await dialog.locator(".row button").first().click();
    await expect(dialog).toContainText("查看模板");
    await dialog.getByRole("link", { name: /查看模板/ }).click();
    const templates = page.locator(".service-plans");
    await expect(templates.locator(".plan-card")).toHaveCount(1);
    await templates.getByRole("button", { name: "列表", exact: true }).click();
    await expect(templates.locator("tbody tr")).toHaveCount(1);
    await page.locator('[data-links-for="plan"]').first().click();
    await dialog
      .getByRole("link", { name: /查看出口/ })
      .first()
      .click();
    await expect(page.locator("[data-exit-line]")).toHaveCount(1);
    await page.getByRole("button", { name: "显示全部", exact: true }).click();
    await expect(page).not.toHaveURL(/line_id=/);
  });
}

test("Search by type in overview, return to the filtered results and close a nested dialog", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 880 });
  await page.addInitScript(() => localStorage.setItem("rw_minishop_demo_language", "zh-hans"));
  await page.goto("/demo/runtime/admin/console-overview?mock=services&theme_preview=light");
  await page.locator('[data-links-for="all"]').click();
  const dialog = page.getByRole("dialog", { name: "用户、套餐与线路" });
  await dialog.getByRole("button", { name: "用户", exact: true }).click();
  await dialog.getByRole("textbox").fill("Demo");
  await expect(dialog.locator(".entity")).toHaveCount(1);
  await dialog.locator(".entity button").click();
  await expect(dialog).toContainText("用户名下的套餐");
  await dialog.getByRole("button", { name: "返回搜索" }).click();
  await expect(dialog.getByRole("textbox")).toHaveValue("Demo");
  await dialog.locator(".entity button").click();
  await dialog.locator(".entity button").first().click();
  await dialog.getByRole("link", { name: /管理这份套餐/ }).click();
  const detail = page.locator('[data-links-for="service"]');
  await detail.click();
  await expect(dialog).toContainText("线路与出口");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(detail).toBeVisible();
});

test("Open the selected node and its group from search without losing the admin route", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("rw_minishop_demo_language", "zh-hans"));
  await page.goto("/demo/runtime/admin/console-overview?mock=services&theme_preview=dark");
  await page.locator('[data-links-for="all"]').click();
  const dialog = page.getByRole("dialog", { name: "用户、套餐与线路" });
  await dialog.getByRole("button", { name: "节点", exact: true }).click();
  await dialog.locator(".entity button").first().click();
  await dialog.getByRole("link", { name: /查看节点/ }).click();
  await page.locator('[data-links-for="node"]').click();
  await dialog.getByRole("button", { name: "Shared HK", exact: true }).click();
  await dialog.getByRole("link", { name: /管理节点组/ }).click();
  await expect(page.locator('[data-links-for="group"]')).toBeVisible();
  await expect(page).toHaveURL(/node-resources.*resource_id=/);
});
