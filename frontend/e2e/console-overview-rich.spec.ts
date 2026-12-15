import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import {
  consoleNodeFixture,
  consoleNodeDetailFixture,
  consoleNodeTrafficFixture,
} from "../src/lib/admin/consoleNodesFixtures";

async function install(page: Page, language: string, scenario = "normal") {
  await page.addInitScript(
    ({ node, detail, traffic, language, scenario }) => {
      localStorage.setItem("rw_minishop_demo_language", language);
      type Reply = Record<string, unknown>;
      type Props = { api: (path: string, options?: RequestInit) => Promise<Reply> };
      type Bundle = { mount: (target: HTMLElement, props: Props) => unknown };
      const harness = { fail: false, paths: [] as string[], statsReturned: false };
      Object.defineProperty(window, "overviewHarness", { value: harness });
      let bundle: Bundle | undefined;
      Object.defineProperty(window, "SubscriptionWebAppAdmin", {
        configurable: true,
        get: () => bundle,
        set(value: Bundle) {
          const mount = value.mount;
          value.mount = (target, props) =>
            mount(target, {
              ...props,
              api: async (path, options) => {
                const url = new URL(path, "https://fixture.test");
                harness.paths.push(path);
                if (harness.fail && url.pathname === "/admin/support/stats")
                  return { ok: false, error: "temporarily_unavailable" };
                if (scenario === "denied" && url.pathname === "/admin/console/summary")
                  return { ok: false, error: "forbidden" };
                if (
                  (scenario === "slow-summary" && url.pathname === "/admin/console/summary") ||
                  (scenario === "denied" && url.pathname === "/admin/support/stats")
                ) {
                  await new Promise<void>((resolve) =>
                    window.addEventListener("fixture-release-summary", () => resolve(), {
                      once: true,
                    })
                  );
                }

                if (url.pathname === "/admin/service-plans" && scenario === "plans-denied")
                  return { ok: false, error: "forbidden" };
                if (url.pathname === "/admin/service-plans" && scenario === "plans-unavailable")
                  return { ok: false, error: "temporarily_unavailable" };
                if (scenario === "workbench" && url.pathname === "/admin/service-plans") {
                  const makePlan = (id: string, name: string, group: string) => ({
                    id,
                    enabled: true,
                    terms: { name, resource_type: "shared", squad_uuids: [group] },
                  });
                  return {
                    ok: true,
                    total: 3,
                    plans: [
                      makePlan("first", "亚洲畅享 · 100 GB", node.groups[0].id),
                      makePlan("second", "香港月包 · 50 GB", node.groups[0].id),
                      makePlan("third", "日本轻量 · 30 GB", "jp"),
                    ],
                  };
                }
                if (scenario === "workbench" && url.pathname === "/admin/console/nodes") {
                  const rows = [
                    {
                      ...node,
                      name: "九龙 01",
                      status: "online",
                      groups: [{ ...node.groups[0], name: "香港高速组" }],
                    },
                    {
                      ...node,
                      name: "东京 02",
                      country_code: "JP",
                      address: "192.0.2.2",
                      id: "tokyo",
                      status: "offline",
                      groups: [{ name: "东京标准组", id: "jp" }],
                    },
                    {
                      ...node,
                      name: "裕廊 01",
                      country_code: "SG",
                      address: "192.0.2.3",
                      id: "sg",
                      status: "unknown",
                      groups: [{ name: "新加坡备用组", id: "sg" }],
                    },
                  ];
                  const status = url.searchParams.get("status");
                  if (
                    url.searchParams.has("inventory_only") &&
                    (status === "offline" || status === "unknown")
                  ) {
                    return {
                      ok: true,
                      nodes: rows.filter((row) => row.status === status),
                      total: status === "offline" ? 4 : 2,
                      page: 0,
                      page_size: 1,
                      coverage: "partial",
                      sources: detail.sources,
                      traffic: null,
                      cache_ttl_seconds: 15,
                    };
                  }
                  return {
                    ok: true,
                    nodes: rows.map((row, i) => ({
                      ...row,
                      daily_traffic: [12, 25, 17, 33, 22, 37, 19].map((v, index) => ({
                        date: "2026-10-" + (18 + index),
                        bytes: (v + i * 3) * (3 - i) * 2 ** 30,
                      })),
                    })),
                    total: 12,
                    page: 0,
                    page_size: 5,
                    coverage: "partial",
                    sources: detail.sources,
                    traffic: {
                      ...traffic,
                      preset: "7d",
                      start_at: "2026-10-18T00:00:00Z",
                      inventory_nodes: 12,
                      matched_nodes: 3,
                    },
                    cache_ttl_seconds: 15,
                  };
                }
                if (url.pathname === "/admin/console/nodes") {
                  const preview = url.searchParams.has("inventory_only");
                  if (scenario === "slow-nodes" && !preview)
                    await new Promise<void>((resolve) =>
                      window.addEventListener("fixture-release-nodes", () => resolve(), {
                        once: true,
                      })
                    );
                  if (harness.fail) throw new Error("fixture_unavailable");
                  const preset = url.searchParams.get("traffic_window") || "today";
                  return {
                    ok: true,
                    nodes: [
                      {
                        ...node,
                        name: "Zero node",
                        status: "online",
                        window_traffic_bytes: 0,
                        window_traffic_quality: "reported",
                      },
                      { ...node, id: "second", name: "Missing node" },
                    ],
                    total: 10,
                    page: 0,
                    page_size: 5,
                    coverage: "partial",
                    sources: detail.sources,
                    traffic: preview
                      ? null
                      : {
                          ...traffic,
                          preset,
                          start_at: preset === "7d" ? "2026-10-18T00:00:00Z" : traffic.start_at,
                        },
                    cache_ttl_seconds: 15,
                  };
                }
                if (url.pathname.startsWith("/admin/console/nodes/")) {
                  const second = url.pathname.endsWith("/second");
                  if (!second) await new Promise((resolve) => setTimeout(resolve, 80));
                  return {
                    ok: true,
                    ...detail,
                    node: {
                      ...node,
                      id: second ? "second" : node.id,
                      name: second ? "Missing node" : "Zero node",
                    },
                    services: second
                      ? []
                      : [
                          ...detail.services,
                          { ...detail.services[0], id: "second", name: "Second service" },
                        ],
                  };
                }
                if (
                  url.pathname === "/admin/console/operations" &&
                  url.searchParams.get("limit") === "4"
                )
                  return {
                    ok: true,
                    total: 1,
                    observed_at: node.observed_at,
                    next_cursor: null,
                    operations: [
                      {
                        id: "todo-fixture",
                        record_type: "execution",
                        service_id: "a".repeat(32),
                        customer: { user_id: 42, first_name: "QA" },
                        service_name: "Review this service",
                        phase: "delivery",
                        status: "failed",
                        error_code: "private-token-must-not-display",
                        ...(scenario === "workbench"
                          ? {
                              customer: { user_id: 42, first_name: "林晓" },
                              service_name: "香港月包 · 50 GB",
                              attempt_count: 2,
                              attempted_at: node.observed_at,
                              error_code: "subscription_path_unconfirmed",
                            }
                          : {}),
                        first_failed_at: node.observed_at,
                        created_at: node.observed_at,
                      },
                    ],
                  };
                if (url.pathname === "/admin/support/tickets")
                  return {
                    ok: true,
                    tickets: [
                      {
                        ticket_id: 123,
                        subject:
                          scenario === "workbench"
                            ? "换了手机，怎么重新导入订阅？"
                            : "Connection drops",
                        user_id: 910002,
                        user: { username: "liang", user_id: 910002 },
                        priority: "high",
                        category: "technical",
                        status: "awaiting_admin",
                        last_message_at: node.observed_at,
                      },
                    ],
                    total: 1,
                  };
                const result = await props.api(path, options);
                if (
                  scenario === "weekly" &&
                  url.pathname === "/admin/users" &&
                  Array.isArray(result.users)
                ) {
                  const samples = [68, 31, null];
                  const users = result.users.slice(0, 3).map((user, index) => ({
                    ...user,
                    first_name: ["林晓", "周宁", "陈佳"][index],
                    last_name: "",
                    independent_services: {
                      ...user.independent_services,
                      total: 2,
                      weekly_bytes:
                        samples[index] === null ? null : Number(samples[index]) * 2 ** 30,
                      remaining_plan: "香港月包",
                      remaining_bytes: (index + 1) * 4 * 2 ** 30,
                    },
                  }));
                  return { ...result, users, total: users.length };
                }
                if (url.pathname === "/admin/support/stats") harness.statsReturned = true;
                return result;
              },
            });
          bundle = value;
        },
      });
    },
    {
      node: consoleNodeFixture,
      detail: consoleNodeDetailFixture,
      traffic: consoleNodeTrafficFixture,
      language,
      scenario,
    }
  );
}

for (const width of [1440, 390])
  for (const language of ["en", "ru", "zh-hans"]) {
    const locale = JSON.parse(readFileSync(`../locales/${language}.json`, "utf8"));
    const at = (key: string) => locale[`admin_${key}`];
    test(`overview keeps brief traffic and feedback, with detail-only graphs excluded at ${width}px in ${language}`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 950 });
      await install(page, language);
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(
        "/demo/runtime/admin/console-overview?mock=services&theme_preview=dark&nodes_view=unmanaged"
      );
      const chart = page.locator('[data-overview-chart="traffic"]');
      const todos = page.locator("[data-overview-todos]");
      await expect(todos).toContainText("Review this service");
      await expect(todos.locator("[data-signal=tasks] strong")).toHaveText("1");
      await expect(todos.locator("[data-signal=offline] strong")).toHaveText(at("console_unknown"));
      await expect(todos.locator("[data-signal=unknown] strong")).toHaveText(at("console_unknown"));
      await expect(todos).toContainText(at("console_ops_unclassified_error"));
      await expect(todos).not.toContainText("private-token-must-not-display");
      expect(
        await todos.evaluate((node) =>
          Boolean(
            node.compareDocumentPosition(document.querySelector(".operations-priority")!) &
            Node.DOCUMENT_POSITION_FOLLOWING
          )
        )
      ).toBe(true);
      await todos
        .getByRole("button", { name: at("console_global_open_service"), exact: true })
        .click();
      await expect(page).toHaveURL(/detail_service_id=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/);
      await expect(page).toHaveURL(/needs_attention=true/);
      await page.goBack();
      await page.getByRole("button", { name: at("console_check_unknown"), exact: true }).click();
      await expect(page).toHaveURL(/nodes_status=unknown/);
      await page.goBack();
      await page.getByRole("button", { name: at("console_check_offline"), exact: true }).click();
      await expect(page).toHaveURL(/nodes_status=offline/);
      await page.goBack();

      await expect(chart).toContainText(at("console_visual_history_missing"));
      await expect(page.locator('[data-ticket-id="123"]')).toContainText("Connection drops");
      await expect(page.locator("[data-overview-relations]")).toHaveCount(0);
      await expect(page.locator("[data-customer-relations]")).toHaveCount(0);
      await expect(page.locator(".metric-history-card")).toHaveCount(0);
      await expect(page.locator("[data-overview-chart=services]")).toHaveCount(0);
      await expect(page.getByRole("region", { name: at("console_visual_topics") })).toBeVisible();
      await expect(chart.locator("[data-overview-window]")).toContainText("2026-10-18");
      await page.evaluate(() => {
        (window as typeof window & { overviewHarness: { fail: boolean } }).overviewHarness.fail =
          true;
      });
      await page
        .locator(".overview-intro")
        .getByRole("button", { name: at("refresh"), exact: true })
        .click();
      await expect(chart).toContainText(at("console_stale"));
      await expect(page.locator("[data-feedback-waiting]")).toHaveText(at("console_unknown"));
      for (const key of ["offline", "unknown", "feedback"]) {
        await expect(todos.locator(`[data-signal=${key}] strong`)).toHaveText(
          at("console_unknown")
        );
      }
      await expect(chart.locator("[data-overview-window]")).toContainText("2026-10-18");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      );
      await page.screenshot({ path: testInfo.outputPath("overview-aligned.png"), fullPage: true });
      await page.evaluate(() => {
        (window as typeof window & { overviewHarness: { fail: boolean } }).overviewHarness.fail =
          false;
      });
      await page
        .locator("[data-console-metric=nodes]")
        .getByRole("button", { name: at("console_open_nodes"), exact: true })
        .click();
      await expect(page).toHaveURL(/section=nodes/);
      await expect(page.locator(".node-detail")).toHaveCount(0);
      await expect(page.locator(".metric-history-card")).toHaveCount(0);
      await expect(page.locator(".console-nodes [data-node-traffic-comparison]")).toBeVisible();
      expect(errors).toEqual([]);
    });
  }

test("overview renders ready panels while one summary request is still pending", async ({
  page,
}) => {
  await install(page, "zh-hans", "slow-summary");
  await page.goto("/demo/runtime/admin/console-overview?mock=services&theme_preview=dark");
  const overview = page.locator(".console-overview");
  await expect(overview).toHaveAttribute("aria-busy", "false");
  const summaryReads = () =>
    page.evaluate(
      () =>
        (
          window as typeof window & { overviewHarness: { paths: string[] } }
        ).overviewHarness.paths.filter((path) => path === "/admin/console/summary").length
    );
  await expect.poll(summaryReads).toBe(1);
  await overview.locator(".overview-details > summary").click();
  await expect.poll(summaryReads).toBe(1);
  await expect(page.locator("[data-node-card-id]").first()).toBeVisible();
  await expect(page.locator('[data-ticket-id="123"]')).toBeVisible();
  await expect(page.locator("[data-overview-todos]")).toContainText("Review this service");
  await page.evaluate(() => window.dispatchEvent(new Event("fixture-release-summary")));
  await expect(overview.locator("[data-summary-observed-at]")).toBeVisible();
});

for (const section of ["console-overview", "nodes"]) {
  test(`slow node metrics leave inventory usable in ${section}`, async ({ page }) => {
    await install(page, "zh-hans", "slow-nodes");
    await page.goto(`/demo/runtime/admin/${section}?mock=services&theme_preview=dark`);
    await expect(page.locator("[data-node-card-id]").first()).toBeVisible();
    await expect(page.getByText("正在读取节点流量和地区…", { exact: true })).toBeVisible();
    await expect(page.locator("[data-node-card-id]").first()).not.toContainText(
      "未提供该窗口的统计"
    );
    await page.evaluate(() => window.dispatchEvent(new Event("fixture-release-nodes")));
    await expect(page.locator("[data-overview-window]")).toBeVisible();
  });
}

test("a denied overview read clears earlier panels and ignores late responses", async ({
  page,
}) => {
  await install(page, "zh-hans", "denied");
  await page.goto("/demo/runtime/admin/console-overview?mock=services&theme_preview=dark");
  await expect(page.locator(".console-overview > [role=alert]")).toBeVisible();
  await expect(page.locator(".console-overview")).toHaveAttribute("aria-busy", "false");
  await expect(page.locator("[data-node-card-id]")).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("fixture-release-summary")));
  await page.waitForFunction(
    () =>
      (window as typeof window & { overviewHarness: { statsReturned: boolean } }).overviewHarness
        .statsReturned
  );
  await expect(page.locator("[data-node-card-id]")).toHaveCount(0);
  await expect(page.locator("[data-summary-observed-at]")).toHaveCount(0);
});

for (const width of [1440, 390]) {
  test(`customer comparison and overview shortcuts at ${width}px`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width, height: 950 });
    await install(page, "zh-hans", "weekly");
    const base = "/demo/runtime/admin/";
    const query = "?mock=services&theme_preview=dark";
    await page.goto(base + "users" + query);
    await page.locator(".admin-users-toolbar .admin-view-switch button").last().click();
    const usage = page.getByRole("meter", { name: "相对于本页最高用量" });
    await expect(usage).toHaveCount(2);
    await expect(usage.first()).toHaveAttribute("aria-valuenow", "100");
    await expect(usage.last()).toHaveAttribute("aria-valuenow", "46");
    await expect(page.getByText("数据不全", { exact: true }).filter({ visible: true })).toHaveCount(
      1
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
    await page.screenshot({ path: info.outputPath("customers.png"), animations: "disabled" });
    await page.goto(base + "console-overview" + query);
    await page.getByRole("button", { name: "开通或续期", exact: true }).click();
    const picker = page.getByRole("dialog", { name: "选择要开通或续期的客户" });
    await picker.getByRole("button", { name: /林晓/ }).click();
    await expect(page.getByRole("dialog", { name: /开通服务.*林晓/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "新建套餐", exact: true }).click();
    const plan = page.getByRole("dialog", { name: "新建套餐" });
    await expect(plan).toBeVisible();
    await plan.getByLabel("套餐名称", { exact: true }).fill("香港共享");
    await plan.getByRole("spinbutton").first().fill("100");
    await plan.getByRole("spinbutton").last().fill("90");
    await plan.getByLabel("价格", { exact: true }).fill("20");
    await expect(plan.locator(".plan-preview")).toContainText("100 GiB");
    await plan.locator(".extra-options summary").click();
    await expect(plan.getByText("币种（ISO 代码）", { exact: true })).toBeVisible();
    await plan.locator(".extra-options summary").click();
    await page.screenshot({ path: info.outputPath("plan.png"), animations: "disabled" });
    await page.keyboard.press("Escape");
    await page.goBack();
    await page.getByRole("button", { name: "开始接入节点", exact: true }).click();
    const wizard = page.getByRole("dialog", { name: "登记节点" });
    await expect(wizard.getByRole("button", { name: "新服务器，需要安装" })).toBeVisible();
    await expect(wizard.getByRole("button", { name: "已安装，登记节点" })).toBeVisible();
    await page.screenshot({ path: info.outputPath("onboarding.png") });
    expect(errors).toEqual([]);
  });
}

for (const width of [1440, 390]) {
  for (const theme of ["dark", "light"]) {
    test(`workbench separates sample status and template membership at ${width}px in ${theme}`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height: 990 });
      await install(page, "zh-hans", "workbench");
      await page.addInitScript(
        (mode) => localStorage.setItem("rw_webapp_theme_mode_v1", mode),
        theme
      );
      await page.goto("/demo/runtime/admin/console-overview?mock=services");
      await expect(page.locator(".admin-screen-wrap")).toHaveCSS("color-scheme", theme);
      const home = page.locator(".console-overview");
      await expect(home).toHaveAttribute("aria-busy", "false");
      await expect(home).toContainText("库存 12 个，显示 3 个");
      await expect(home.locator(".overview-signals")).toContainText("1 / 3");
      await expect(home.locator("[data-signal=offline] strong")).toHaveText("4");
      await expect(home.locator("[data-signal=unknown] strong")).toHaveText("2");
      const reads = await page.evaluate(() =>
        (
          window as typeof window & { overviewHarness: { paths: string[] } }
        ).overviewHarness.paths.filter(
          (path) => path.includes("inventory_only=true") && path.includes("status=")
        )
      );
      expect(reads).toHaveLength(2);
      expect(reads.every((path) => path.includes("page_size=1"))).toBe(true);
      const rows = home.locator("[data-node-card-id]");
      await expect(rows).toHaveCount(3);
      await expect(rows.first().getByRole("link")).toHaveCount(3);
      await expect(rows.nth(1)).toContainText("管理离线");
      await expect(rows.nth(1)).toContainText("日本轻量");
      await expect(rows.last()).toContainText("未关联当前模板");
      await expect(rows.last()).toContainText("管理状态未知");
      expect(
        await home.evaluate((element) => element.scrollWidth - element.clientWidth)
      ).toBeLessThanOrEqual(1);
      await page.screenshot({
        path: info.outputPath(`example-${theme}-${width}.png`),
        animations: "disabled",
      });
      if (width < 700) {
        await home.locator(".operations-priority").scrollIntoViewIfNeeded();
        await page.screenshot({
          path: info.outputPath(`inventory-${theme}-${width}.png`),
          animations: "disabled",
        });
      }
    });
  }
}

test("unreadable plan catalog keeps node status but never declares zero matches", async ({
  page,
}) => {
  await install(page, "zh-hans", "plans-unavailable");
  await page.goto("/demo/runtime/admin/console-overview?mock=services");
  const row = page.locator("[data-node-card-id]").first();
  await expect(row).toContainText("模板关联暂不可用");
  await expect(row).toContainText("管理在线");
  await expect(row).not.toContainText("未关联当前模板");
});

test("catalog access denial clears the workbench", async ({ page }) => {
  await install(page, "zh-hans", "plans-denied");
  await page.goto("/demo/runtime/admin/console-overview?mock=services");
  await expect(page.locator(".console-overview")).toHaveAttribute("aria-busy", "false");
  await expect(page.locator("[data-node-card-id], [data-ticket-id], .service-todo")).toHaveCount(0);
});
