import { consoleNodeServiceFixture } from "../src/lib/admin/consoleNodesFixtures";
import { expect, test } from "@playwright/test";
import { capture, installResources, labels, query, observed } from "./fixtures/resource-operations";

for (const width of [1440, 390]) {
  test.describe(`Publication at ${width}`, () => {
    test.use({
      viewport: { width, height: 960 },
      timezoneId: width === 390 ? "Asia/Shanghai" : "UTC",
    });
    test("previews HY2 from an existing inbound and blocks expired certificates", async ({
      page,
    }, info) => {
      const label = labels("zh-hans");
      const fixture = await installResources(page, "zh-hans");
      const { catalog } = fixture;
      const group = catalog.groups[1];
      group.name = "Tri-Network Optimized";
      const inbound = catalog.profiles[0].inbounds.find((item) => item.id === group.inbound_ids[0]);
      if (!inbound) throw new Error("Missing HY2 inbound");
      Object.assign(inbound, { protocol: "hy2", tag: "hy2-main" });
      const choice = catalog.protocol_options?.[0];
      if (!choice) throw new Error("Missing protocol fixture");
      catalog.protocol_options = [
        {
          ...choice,
          protocol: "hy2",
          transport: "udp",
          security: "tls",
          inbound_id: group.inbound_ids[0],
          host_ids: [],
          group_ids: [group.id],
        },
      ];
      await page.goto(`/demo/runtime/admin/node-resources${query}`);
      await page.getByRole("button", { name: label("protocol_publish"), exact: true }).click();
      const dialog = page.getByRole("dialog", { name: label("protocol_publish") });
      const field = (key: string) => dialog.getByLabel(label(key), { exact: true });
      await dialog.getByRole("button", { name: label("protocol_entry") }).click();
      const entry = page.getByRole("option", { name: /HY2/ });
      await expect(entry).toBeVisible();
      await page.screenshot({ path: info.outputPath("protocol-menu.png"), animations: "disabled" });
      await entry.click();
      await field("protocol_region").fill("Hong Kong");
      await field("console_catalog_endpoint").fill("hk.example.test");
      await field("console_catalog_port").fill("443");
      const date = dialog.locator(".date-input");
      const fillExpiry = async (year: string) => {
        for (const [part, value] of Object.entries({
          month: "01",
          day: "01",
          year,
          hour: "10",
          minute: "00",
        })) {
          await date.locator(`[data-segment="${part}"]`).pressSequentially(value);
        }
      };
      await fillExpiry("2020");
      await field("protocol_confirm").check();
      const preview = dialog.getByRole("button", {
        name: label("console_resource_preview"),
        exact: true,
      });
      await expect(preview).toBeDisabled();
      await expect(dialog).toContainText(label("protocol_certificate"));
      await dialog
        .locator(".date-input-shell")
        .getByRole("button", { name: label("clear") })
        .click();
      await expect(field("protocol_confirm")).not.toBeChecked();
      await fillExpiry("2099");
      await field("protocol_confirm").check();
      await capture(page, dialog, info, "protocol-draft");
      await preview.click();
      await expect(dialog.locator(".resource-preview-result")).toContainText("HY2 - Hong Kong");
      const reviewedExpiry = width === 390 ? "2099-01-01 10:00" : "2099-01-01 18:00";
      const storedExpiry = width === 390 ? "2099-01-01T02:00:00Z" : "2099-01-01T10:00:00Z";
      await expect(dialog.locator(".resource-preview-result")).toContainText(
        reviewedExpiry + " · " + label("pub_timezone")
      );
      await capture(page, dialog, info, "protocol-impact");
      expect(
        fixture.trace.calls.find((call) => call.path.endsWith("/preview"))?.body
      ).toMatchObject({
        change: {
          operation: "host_create",
          node_ids: [choice.node_id],
          group_ids: [group.id],
          group_mode: "ALLOW_ONLY",
          publication: { protocol: "hy2", transport: "udp", certificate_expires_at: storedExpiry },
        },
      });
      expect(fixture.writes()).toHaveLength(0);
      await expect(dialog.locator(".resource-preview-result")).toContainText(group.name);
      await dialog
        .getByRole("checkbox", { name: label("console_resource_confirm"), exact: true })
        .check();
      await dialog.getByRole("button", { name: label("resource_ops_submit"), exact: true }).click();
      await expect(dialog).toContainText(label("resource_ops_status_pending"));
      expect(fixture.writes()).toHaveLength(1);
      const done = observed(await fixture.row(), "succeeded");
      expect(done.change).toMatchObject({ publication: { certificate_expires_at: storedExpiry } });
      if (!done.observation) throw new Error("Missing publication readback");
      done.observation.publication_digest = "b".repeat(64);
      fixture.seed(done);
      await dialog.getByRole("link", { name: label("resource_ops_open_record") }).click();
      const record = page.getByRole("dialog", { name: label("resource_ops_detail") });
      await expect(record).toContainText(label("resource_ops_runtime_unverified"));
      await expect(
        record.getByRole("button", { name: label("resource_ops_recovery_preview") })
      ).toBeVisible();
      await expect(record).toContainText(label("protocol_undo_create"));
      await expect(record).toContainText(reviewedExpiry + " · " + label("pub_timezone"));
      expect(fixture.writes()).toHaveLength(1);
      fixture.finish();
    });
    test("checks a service only on demand and links to its visible line", async ({
      page,
    }, info) => {
      const fixture = await installResources(page, "zh-hans");
      const option = fixture.catalog.protocol_options?.[0];
      if (!option) throw new Error("Missing service node observation");
      option.blockers = ["protocol_node_offline"];
      await page.goto(
        `/demo/runtime/admin/services${query}&service_id=${consoleNodeServiceFixture.service.id}`
      );
      const resources = page.locator("[data-service-resources]");
      await expect(resources).toBeVisible();
      expect(fixture.trace.calls.filter((call) => call.path.endsWith("/resources"))).toHaveLength(
        0
      );
      await resources.locator(":scope > summary").click();
      const check = resources.locator("details.publication");
      await expect(check).toBeVisible();
      expect(fixture.trace.calls.filter((call) => call.path.endsWith("/publication"))).toHaveLength(
        0
      );
      await check.locator("summary").click();
      await expect(check.locator("[data-line-state=returned] a")).toHaveAttribute(
        "href",
        new RegExp(fixture.catalog.hosts[0].id)
      );
      await capture(page, check, info, "service");
      const label = labels("zh-hans");
      await expect(check).toContainText(label("pub_timezone"));
      await expect(check.locator("[data-line-state=returned]")).toContainText(
        label("protocol_node_offline")
      );
      await check.getByRole("button", { name: label("pub_review_operations") }).click();
      const diagnostics = page.getByRole("dialog", { name: label("console_ops_title") });
      await expect(diagnostics.locator(".expiry-comparison")).toBeVisible();
      await expect(diagnostics).toContainText(consoleNodeServiceFixture.service.id);
      await capture(page, diagnostics, info, "service-diagnostics");
      expect(fixture.writes()).toHaveLength(0);
      fixture.finish();
    });
    test("distinguishes placeholder responses from matched lines", async ({ page }, info) => {
      const language = width === 390 ? "ru" : "en";
      const label = labels(language);
      const fixture = await installResources(page, language);
      fixture.trace.unclassifiedOnly = true;
      await page.goto(
        `/demo/runtime/admin/services${query}&service_id=${consoleNodeServiceFixture.service.id}`
      );
      const resources = page.locator("[data-service-resources]");
      await expect(resources).toBeVisible();
      expect(fixture.trace.calls.filter((call) => call.path.endsWith("/resources"))).toHaveLength(
        0
      );
      await resources.locator(":scope > summary").click();
      const check = resources.locator("details.publication");
      await check.locator("summary").click();
      await expect(check).toContainText(
        label("pub_read_available").replace("{count}", "4").replace("{matched}", "0")
      );
      await expect(check.locator("[data-line-state=ambiguous]")).toContainText(
        label("pub_line_ambiguous")
      );
      await expect(check.locator("[data-line-state=absent]")).toHaveCount(0);
      await capture(page, check, info, "unclassified");
      expect(fixture.writes()).toHaveLength(0);
      fixture.finish();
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
      await root.locator(`[data-resource-id="${group.id}"] button.open`).first().click();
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
