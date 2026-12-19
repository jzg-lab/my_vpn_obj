import { expect, test, type Page } from "@playwright/test";

const pages = {
  "console-overview": "[data-console-summary=services]",
  users: ".customer-card",
  services: ".service-card",
  nodes: ".node-card",
  "node-resources": ".resource-topology",
  "dedicated-exits": ".dedicated-exit-card",
  "service-plans": ".plan-card",
  customer: "[data-service-id]",
};

async function open(page: Page, section: keyof typeof pages) {
  const path = section === "customer" ? "services" : "admin/" + section;
  await page.goto(
    "/demo/runtime/" +
      path +
      "?mock=services&delivery=1&relations_demo=1&visual_demo=1&default_language=zh-hans&theme_preview=dark"
  );
  await expect(page.locator(pages[section]).first()).toBeVisible();
  const shell = page.locator(".service-theme").first();
  await expect(shell).toHaveCSS("--bg", "#f4f7f8");
  await expect(shell).toHaveCSS("--accent", "#0b746f");
  await expect(shell).toHaveCSS("--info", "#315e90");
  await page.evaluate(() => document.fonts.ready.then(() => true));
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("rw_minishop_demo_language", "zh-hans"));
});

for (const width of [320, 390, 768, 1024, 1440]) {
  test("independent pages fit the viewport at " + width + "px", async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width, height: width === 1440 ? 1200 : 930 });
    for (const section of Object.keys(pages) as (keyof typeof pages)[]) {
      await test.step(section, async () => {
        await open(page, section);
        if (section === "users" && width >= 900)
          await expect(page.locator("[data-preview-service]")).toHaveCount(2);
        if (section === "node-resources")
          await expect(page.locator(".templates .entity-card").first()).toBeVisible();
        if (section === "customer") {
          await expect(page.locator("[data-service-id]")).toHaveCount(2);
          await expect(page.locator("[data-service-remaining]").first()).toHaveText("76.6 GiB");
          await expect(page.locator(".usage-ring").nth(1)).toHaveText(/59.1%/);
        }
        const overflow = await page.evaluate((selector) => {
          const checks = document.querySelectorAll(
            ".admin-main, .console-overview, .console-nodes, .node-toolbar, .services-screen, .admin-header, .customer-toolbar, " +
              selector
          );
          return [...checks]
            .filter(
              (element) => element.clientWidth && element.scrollWidth > element.clientWidth + 2
            )
            .map((element) => [element.className, element.scrollWidth - element.clientWidth]);
        }, pages[section]);
        expect.soft(overflow, section).toEqual([]);
        expect
          .soft(await page.evaluate(() => document.documentElement.scrollWidth), section)
          .toBeLessThanOrEqual(width + 2);
        if (width === 390 || width === 1440)
          await page.screenshot({
            path: info.outputPath("review-" + section + "-" + width + ".png"),
            animations: "disabled",
          });
      });
    }
    expect(errors).toEqual([]);
  });
}
for (const width of [390, 1440]) {
  test(
    "service detail covers sticky cards and deletion refreshes both counts at " + width + "px",
    async ({ page }, info) => {
      await page.setViewportSize({ width, height: 950 });
      await open(page, "users");
      const customer = page.locator(".customer-card").first();
      const preview = page.locator("[data-preview-user]");
      if (width === 390) await customer.locator("h3 button").click();
      await expect(preview.locator("[data-preview-service]")).toHaveCount(2);
      const kept = await preview
        .locator("[data-preview-service]")
        .last()
        .getAttribute("data-preview-service");
      await preview.getByRole("button", { name: "查看服务", exact: true }).first().click();
      const detail = page.getByRole("dialog", { name: "服务详情", exact: true });
      await expect(detail.locator(".quota")).toBeVisible();
      expect(
        await detail.evaluate((dialog) => {
          const card = dialog.querySelector(".dialog-card")!;
          const r = card.getBoundingClientRect();
          const leaks = [
            ...document.querySelectorAll(".customer-card footer button, .customer-card summary"),
          ].filter((button) => {
            const b = button.getBoundingClientRect();
            const x = b.x + b.width / 2,
              y = b.y + b.height / 2;
            return (
              x > r.left &&
              x < r.right &&
              y > r.top &&
              y < r.bottom &&
              button.contains(document.elementFromPoint(x, y))
            );
          });
          return [
            Boolean(dialog.closest(".preview-dock")),
            leaks.length,
            card.scrollWidth - card.clientWidth,
          ];
        })
      ).toEqual([false, 0, 0]);
      await detail.locator("[data-service-more] summary").click();
      await expect(detail.getByRole("button", { name: "查看历史" })).toBeVisible();
      await page.screenshot({
        path: info.outputPath("service-overlap.png"),
        animations: "disabled",
      });
      await detail.getByRole("button", { name: "删除服务", exact: true }).click();
      const confirmation = page.getByRole("dialog", { name: "删除服务", exact: true });
      await expect(confirmation.locator("input, textarea, [role=checkbox]")).toHaveCount(0);
      await confirmation.getByRole("button", { name: "永久删除", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(customer.locator("header [data-customer-service-total]")).toHaveAttribute(
        "data-customer-service-total",
        "1"
      );
      await expect(preview.locator("[data-preview-service]")).toHaveCount(1);
      await expect(preview.locator("[data-preview-service]")).toHaveAttribute(
        "data-preview-service",
        kept!
      );
      await expect(customer).not.toContainText("香港轻量专线");
    }
  );
  test(
    "preview follows the customer and renewal can be dismissed at " + width + "px",
    async ({ page }, info) => {
      await page.setViewportSize({ width, height: 950 });
      await open(page, "users");
      const customers = page.locator(".customer-card");
      const preview = page.locator("[data-preview-user]");
      if (width === 390) await customers.first().locator("h3 button").click();
      await expect(preview.locator("[data-preview-service]")).toHaveCount(2);
      await expect(customers.first().locator(".usage-bars progress")).toHaveCount(2);
      const renew = preview.getByRole("button", { name: "续期", exact: true }).first();
      await renew.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("button", { name: "取消", exact: true })).toBeVisible();
      expect(
        await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)
      ).toBeLessThanOrEqual(2);
      await page.screenshot({
        path: info.outputPath("review-renew-" + width + ".png"),
        animations: "disabled",
      });
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(renew).toBeFocused();
      await customers.nth(1).locator("h3 button").click();
      await expect(preview).toHaveAttribute(
        "data-preview-user",
        (await customers.nth(1).getAttribute("data-user-id"))!
      );
      await expect(preview.locator("[data-preview-service]")).toHaveCount(1);
      await expect(preview).toContainText("US 家宽线路");
      await expect(preview).not.toContainText("香港轻量专线");
      await customers.last().locator("h3 button").click();
      await expect(preview.locator("[data-preview-service]")).toHaveCount(0);
      await expect(preview).toHaveAttribute("aria-busy", "false");
    }
  );

  test(
    "group edges and linked resources follow the current selection at " + width + "px",
    async ({ page }) => {
      await page.setViewportSize({ width, height: 950 });
      await open(page, "node-resources");
      const diagram = page.locator(".resource-topology");
      const groups = diagram.locator(".group-name");
      const links = diagram.locator(".links g");
      await expect(diagram.locator(".templates a").first()).toBeVisible();
      if (width === 1440) {
        await expect(links.first()).toBeAttached();
        await expect(diagram.locator(".links .template").first()).toBeAttached();
      } else await expect(diagram.locator(".links")).toBeHidden();
      await groups.nth(1).click();
      await expect(groups.nth(1)).toHaveAttribute("aria-pressed", "true");
      await expect(diagram.locator(".templates a")).toHaveCount(0);
      await expect(diagram.locator(".links .template")).toHaveCount(0);
      await expect(diagram.locator(".nodes a")).toHaveCount(1);
      await expect(diagram.locator(".nodes a")).toContainText("jp-std-01");
      if (width === 1440) await expect(links).toHaveCount(2);
      await groups.first().click();
      await expect(diagram.locator(".templates a").first()).toBeVisible();
    }
  );

  test(
    "service relationship and guide are scoped to the selected plan at " + width + "px",
    async ({ page }, info) => {
      await page.setViewportSize({ width, height: 950 });
      await open(page, "services");
      await expect(page.locator(".service-card")).toHaveCount(4);
      const selected = page.locator(".service-card .card-select").nth(1);
      await selected.click();
      const flow = page.locator(".config-flow");
      await expect(flow).toBeInViewport();
      await expect(flow).toContainText(await selected.innerText());
      await flow.getByRole("button", { name: "返回所选服务" }).click();
      await expect(selected).toBeFocused();
      await open(page, "customer");
      const card = page.locator("[data-service-id]").nth(1);
      const id = await card.getAttribute("data-service-id");
      const dialog = page.getByRole("dialog");
      await card.getByRole("button", { name: "使用教程" }).click();
      await expect(dialog.locator(".install-platform-trigger")).toBeVisible();
      await expect(dialog.getByRole("textbox", { name: "导入订阅" })).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await card.getByRole("button", { name: /连接.*导入/ }).click();
      await expect(dialog.getByRole("img", { name: "订阅二维码" })).toBeVisible();
      await expect(dialog.locator(".install-layout, .install-platform-trigger")).toHaveCount(0);
      await expect(dialog.getByRole("button", { name: "下载 PNG" })).toBeEnabled();
      await expect(dialog.getByRole("textbox", { name: "导入订阅" })).toHaveValue(
        new RegExp(id + "$")
      );
      await page.screenshot({
        path: info.outputPath("review-connect-" + width + ".png"),
        animations: "disabled",
      });
      await page.keyboard.press("Escape");
      await expect(card.getByRole("button", { name: /连接.*导入/ })).toBeFocused();
    }
  );
}

test("node side panel follows the selected inventory row without opening maintenance", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 970 });
  await open(page, "nodes");
  const preview = page.locator("[data-node-preview]");
  await expect(preview).toContainText("hk-edge-04");
  await page
    .locator("[data-node-card-id]")
    .last()
    .getByRole("button", { name: "查看关联" })
    .click();
  await expect(preview).toContainText("jp-std-01");
  await expect(preview).toContainText("Shared JP");
  await expect(preview).not.toContainText("Shared HK");
  await expect(page).not.toHaveURL(/node_id=/);
});
