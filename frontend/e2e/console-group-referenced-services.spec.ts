import { expect, test } from "@playwright/test";
import { installResources, labels, query } from "./fixtures/resource-operations";
import { consoleResourceDraftPreviewFixture } from "../src/lib/webapp/mockApi/consoleResourcePreview";

test("group detail reads direct service references and returns from service detail", async ({
  page,
}) => {
  const fixture = await installResources(page, "en");
  const label = labels("en");
  await page.goto(`/demo/runtime/admin/node-resources${query}&resources_kind=group`);
  const root = page.locator(".console-resources");
  await expect(root).toHaveAttribute("aria-busy", "false");
  await root.locator(`[data-resource-id="${fixture.catalog.groups[0].id}"] button.open`).click();
  const detail = page.getByRole("dialog", { name: label("console_catalog_detail"), exact: true });
  await expect(detail).toBeVisible();
  await expect(detail).toContainText(label("console_group_services_not_loaded"));
  await detail
    .getByRole("button", { name: label("console_group_services_load"), exact: true })
    .click();
  await expect(detail.locator(".group-services-summary")).toContainText(
    label("console_group_services_count")
  );
  const preview = fixture.trace.calls.find(
    (call) => call.path === "/admin/console/resources/preview"
  );
  expect(preview?.method).toBe("POST");
  expect(preview?.body).toMatchObject({
    change: {
      operation: "group_inbounds",
      target_id: fixture.catalog.groups[0].id,
      inbound_ids: fixture.catalog.groups[0].inbound_ids,
      name: null,
    },
  });
  const serviceLink = detail.locator("[data-group-service-id]").first();
  await expect(serviceLink).toBeVisible();
  const groupUrl = page.url();
  await serviceLink.click();
  const serviceDetail = page.getByRole("dialog", {
    name: label("console_service_detail"),
    exact: true,
  });
  await expect(serviceDetail).toBeVisible();
  await serviceDetail.locator(".dialog-close-button").click();
  await expect(detail).toBeVisible();
  await expect(serviceLink).toBeFocused();
  expect(page.url()).toBe(groupUrl);
  expect(fixture.writes()).toEqual([]);
  fixture.finish();
});

test("counts only configured or observed references and never turns incomplete coverage into zero", async ({
  page,
}) => {
  const fixture = await installResources(page, "zh-hans");
  const label = labels("zh-hans");
  const group = fixture.catalog.groups[0];
  const preview = consoleResourceDraftPreviewFixture({
    operation: "group_inbounds",
    target_id: group.id,
    inbound_ids: group.inbound_ids,
    name: null,
  });
  const first = preview.direct.services[0];
  const configured = { ...first, configured_group_ids: [group.id], observed_group_ids: [] };
  const observed = {
    ...first,
    service_id: "b".repeat(32),
    configured_group_ids: [],
    observed_group_ids: [group.id],
  };
  const held = {
    ...first,
    service_id: "c".repeat(32),
    configured_group_ids: [],
    observed_group_ids: [],
    group_ids: [group.id],
  };
  preview.direct.services = [held, configured, configured, observed];
  preview.direct.service_total = 3;
  preview.possible_reload.services = [{ ...configured, service_id: "d".repeat(32) }];
  await page.route(
    (url) => url.searchParams.get("path") === "/admin/console/resources/preview",
    (route) => route.fulfill({ json: { ok: true, ...preview } })
  );
  await page.goto(`/demo/runtime/admin/node-resources${query}&resources_kind=group`);
  await page.locator(`[data-resource-id="${group.id}"] button.open`).click();
  const section = page.getByRole("region", { name: label("console_group_services_title") });
  const load = section.getByRole("button", { name: label("console_group_services_load") });
  const total = section.locator(".group-services-summary");
  await load.click();
  await expect(total).toContainText(`${label("console_group_services_count")}: 2`);
  await expect(section.locator("[data-group-service-id]")).toHaveCount(2);
  for (const ref of [configured, observed])
    await expect(section.locator(`[data-group-service-id="${ref.service_id}"]`)).toBeVisible();
  preview.direct.services = [held];
  preview.coverage = "partial";
  await load.click();
  await expect(total).toContainText(label("console_unknown"));
  await expect(section).not.toContainText(label("console_group_services_empty"));
  preview.coverage = "complete";
  await load.click();
  await expect(total).toContainText(`${label("console_group_services_count")}: 0`);
  await expect(section).toContainText(label("console_group_services_empty"));
  expect(fixture.writes()).toEqual([]);
  fixture.finish();
});
