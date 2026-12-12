import { consoleNodeServiceFixture } from "../src/lib/admin/consoleNodesFixtures";
import { expect, test } from "@playwright/test";
import { capture, installResources, labels, query } from "./fixtures/resource-operations";

for (const width of [1440, 390]) {
  test.describe(`Publication at ${width}`, () => {
    test.use({ viewport: { width, height: 960 } });
    test("checks a service only on demand and links to its visible line", async ({
      page,
    }, info) => {
      const fixture = await installResources(page, "zh-hans");
      await page.goto(
        `/demo/runtime/admin/services${query}&service_id=${consoleNodeServiceFixture.service.id}`
      );
      const check = page.locator("details.publication");
      await expect(check).toBeVisible();
      expect(fixture.trace.calls.filter((call) => call.path.endsWith("/catalog"))).toHaveLength(0);
      await check.locator("summary").click();
      await expect(check.locator("a")).toHaveAttribute(
        "href",
        new RegExp(fixture.catalog.hosts[0].id)
      );
      await capture(page, check, info, "service");
      expect(fixture.writes()).toHaveLength(0);
    });
    test("explains an omitted host and missing edit scope without sending any edits", async ({
      page,
    }, info) => {
      const label = labels("zh-hans");
      const fixture = await installResources(page, "zh-hans");
      const { catalog } = fixture;
      const [group, old] = catalog.groups;
      group.name = "Tri-Network Optimized";
      old.name = "Hysteria2";
      group.inbound_ids = [...group.inbound_ids, ...old.inbound_ids];
      const host = catalog.hosts[0];
      host.name = "HY2 - Hong Kong";
      host.group_ids = [old.id];
      host.group_mode = "ALLOW_ONLY";
      catalog.hosts.push({
        ...host,
        name: "VLESS - Hong Kong",
        id: "10000000-0000-4000-8000-000000000008",
        inbound_ids: old.inbound_ids,
        group_ids: [group.id],
      });
      catalog.permissions = [
        {
          operation: "hosts",
          scope: "hosts:list",
          status: "verified",
          last_result: null,
          last_attempt_at: null,
        },
        {
          operation: "host_update",
          scope: "hosts:update",
          status: "missing",
          last_result: "rejected",
          last_attempt_at: catalog.observed_at,
        },
        {
          operation: "group_inbounds",
          scope: "internal-squads:update",
          status: "declared",
          last_result: null,
          last_attempt_at: null,
        },
      ];
      await page.goto(`/demo/runtime/admin/node-resources${query}`);
      const root = page.locator(".console-resources");
      const summary = root.locator(".access summary");
      await summary.click();
      await expect(root.locator('[data-access="host_update"]')).toContainText(
        label("access_missing")
      );
      await capture(page, root.locator(".access"), info, "access");
      await summary.click();
      await root.locator(`[data-resource-id="${group.id}"] button`).first().click();
      const detail = page.getByRole("dialog", {
        name: label("console_catalog_detail"),
        exact: true,
      });
      await expect(detail.locator("[data-published]")).toHaveAttribute("data-published", "1");
      const warning = detail.locator("[data-withheld]");
      await expect(warning).toContainText(label("publish_allow"));
      await warning.scrollIntoViewIfNeeded();
      await capture(page, detail, info, "publication");
      await warning.locator("a").click();
      await detail.locator('[data-resource-action="edit"]').click();
      const editor = page.locator(".resource-draft");
      await editor
        .getByLabel(label("console_resource_name"), { exact: true })
        .fill("HY2 - Hong Kong");
      await editor
        .getByRole("button", { name: label("console_resource_preview"), exact: true })
        .click();
      await expect(editor.locator("[data-permission=missing]")).toContainText("hosts:update");
      await expect(
        editor.getByRole("button", { name: label("resource_ops_submit"), exact: true })
      ).toBeDisabled();
      expect(fixture.writes()).toHaveLength(0);
    });
  });
}
