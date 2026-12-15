import { expect, test, type Page } from "@playwright/test";
import { installServiceReads, service } from "./fixtures/service-reads";

const demo = "/demo/runtime/";
const query = "?mock=services&delivery=1&theme_preview=dark";

async function noOverflow(page: Page) {
  const result = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        "html, .services-screen, .services-tabs, .plan-choice, .service-subscription, .service-appearance, .appearance-panel, .dialog"
      ),
    ]
      .filter((el) => el.scrollWidth > el.clientWidth + 2)
      .map((el) => el.className || el.tagName)
  );
  expect(result).toEqual([]);
}

for (const [width, language] of [
  [320, "ru"],
  [390, "zh-hans"],
  [768, "en"],
  [1024, "zh-hans"],
  [1440, "zh-hans"],
] as const) {
  test(`plan picker and appearance at ${width} in ${language}`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(
      (lang) => localStorage.setItem("rw_minishop_demo_language", lang),
      language
    );
    await page.goto(demo + "services" + query + "&visual_demo=1");
    const toolbar = page.locator(".services-toolbar");
    const cards = page.locator("[data-service-id]");
    await expect(cards).toHaveCount(2);
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
    await expect(page.locator(".app-shell")).toHaveCSS("--bg", "#f4f7f8");
    await expect(page.locator("#app-favicon")).toHaveAttribute("href", /44837060cadf8f1c/);
    await expect(toolbar.getByRole("button")).toHaveCount(3);
    expect(
      await toolbar.evaluate(
        (el) =>
          el.getBoundingClientRect().bottom <=
          document.querySelector(".service-intro")!.getBoundingClientRect().top
      )
    ).toBeTruthy();
    const tabs = toolbar.getByRole("button");
    await tabs.nth(1).click();
    const choices = page.locator("[data-plan-choice]");
    await expect(choices).toHaveCount(2);
    await expect(page.locator(".phone-screen > .app-header")).toHaveCount(0);
    await expect(choices.first().locator(".usage-ring")).toContainText("23.4%");
    await expect(choices.first()).toContainText("76.6 GiB");
    await expect(choices.first()).not.toContainText("#");
    const field = page.locator(".service-subscription input");
    const qr = page.locator(".link-qr-tile img");
    await expect(field).toHaveCount(0);
    await expect(qr).toHaveCount(0);
    await noOverflow(page);
    await page.screenshot({ path: info.outputPath("picker.png"), animations: "disabled" });
    let lastQr = "";
    for (let index = 0; index < 2; index++) {
      const choice = choices.nth(index);
      const id = await choice.getAttribute("data-plan-choice");
      await choice.click();
      await expect(field).toHaveValue(new RegExp(id + "$"));
      await expect(qr).toBeVisible();
      const data = await qr.getAttribute("src");
      expect(data).toMatch(/^data:image\/png/);
      expect(data).not.toEqual(lastQr);
      lastQr = data!;
      await expect(page.locator(".install-platform-trigger")).toHaveCount(0);
      await noOverflow(page);
      if (index === 0) {
        await page.screenshot({ path: info.outputPath("selected.png"), animations: "disabled" });
        await page.locator(".selected-plan button").click();
        await expect(field).toHaveCount(0);
        await expect(qr).toHaveCount(0);
        await expect(choice).toBeFocused();
      }
    }
    await tabs.last().click();
    await expect(tabs.last()).toHaveAttribute("aria-pressed", "true");
    await expect(field).toHaveCount(0);
    await expect(page.locator(".services-screen")).toContainText("29.90 CNY");
    await tabs.first().click();
    await expect(cards).toHaveCount(2);
    await page.goto(demo + "admin/appearance" + query + "&visual_demo=1");
    await expect(page.locator(".service-appearance .sample-plan")).toHaveCount(2);
    await expect(page.locator(".appearance-library, [data-theme-key]")).toHaveCount(0);
    await expect(page.locator(".appearance-favicon-preview .console-mark")).toBeVisible();
    await expect(page.locator(".appearance-brand-settings input[type=url]")).toHaveCount(2);
    await noOverflow(page);
    await page.screenshot({
      path: info.outputPath("appearance.png"),
      animations: "disabled",
      fullPage: true,
    });
    expect(errors).toEqual([]);
  });
}

test("quick import does not load a guide and never displays a mismatched or stale link", async ({
  page,
}) => {
  const fixture = await installServiceReads(page, "user", "zh-hans");
  const calls: string[] = [];
  page.on("request", (request) => {
    const route = new URL(request.url()).pathname;
    if (route.endsWith("/subscription") || route.endsWith("/service-guides")) calls.push(route);
  });
  await fixture.goto();
  const connect = page.locator("[data-service-id]").getByRole("button", { name: /连接.*导入/ });
  await connect.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".link-qr-tile img")).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "导入订阅" })).toHaveValue(/private-service-a$/);
  expect(calls).toEqual(["/api/services/" + service.id + "/subscription"]);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(connect).toBeFocused();
  await page.route("**/api/services/*/subscription", (route) =>
    route.fulfill({
      json: {
        ok: true,
        subscription: {
          service_id: "b".repeat(32),
          subscription_url: "https://subscription.example.test/wrong",
        },
      },
    })
  );
  await connect.click();
  await expect(dialog.getByRole("alert")).toContainText(fixture.copy.wa_services_delivery_failed);
  await expect(dialog.locator("input, .link-qr-tile img")).toHaveCount(0);
  await page.unroute("**/api/services/*/subscription");
  await dialog.getByRole("button", { name: fixture.copy.wa_services_retry }).click();
  await expect(dialog.locator(".link-qr-tile img")).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "导入订阅" })).toHaveValue(/private-service-a$/);
  expect(calls).not.toContain("/api/service-guides");
  expect(fixture.state.writes).toEqual([]);
});

test("same-name plans, unconfirmed usage and a removed selection do not expose another subscription", async ({
  page,
}) => {
  const fixture = await installServiceReads(page, "user", "zh-hans");
  fixture.state.services = [
    service,
    { ...service, id: "b".repeat(32), usage_error: "unavailable" },
  ];
  fixture.state.total = 2;
  await fixture.goto();
  await page.locator(".services-toolbar").getByRole("button", { name: "安装与连接" }).click();
  const choices = page.locator("[data-plan-choice]");
  await expect(choices.first()).toContainText("#aaaaaaaa");
  await expect(choices.last()).toContainText("#bbbbbbbb");
  await expect(choices.last()).toContainText(fixture.copy.wa_services_usage_unknown);
  await expect(choices.last()).not.toContainText("77 GiB");
  expect(fixture.state.subscriptionReads).toBe(0);
  await choices.first().click();
  await expect(page.locator(".service-subscription input")).toHaveValue(/private-service-a$/);
  fixture.state.services = fixture.state.services.slice(1);
  fixture.state.total = 1;
  await fixture.refresh();
  await expect(choices).toHaveCount(1);
  await expect(page.locator(".service-subscription input, .link-qr-tile img")).toHaveCount(0);
  expect(fixture.state.subscriptionReads).toBe(1);
  expect(fixture.state.writes).toEqual([]);
});

test("the refresh button keeps its place in keyboard order while plans load", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const fixture = await installServiceReads(page, "user", "zh-hans");
  fixture.holdNext();
  const tab = page.locator('.services-tabs > button[aria-pressed="true"]');
  const refresh = page.locator(".refresh-services");
  try {
    await fixture.goto();
    await expect.poll(() => fixture.state.reads).toBe(1);
    await expect(refresh).toBeDisabled();
    await tab.focus();
    await page.keyboard.press("Shift+Tab");
    await expect(refresh).toBeFocused();
    await page.keyboard.press("Enter");
  } finally {
    fixture.release();
  }
  await expect(refresh).toBeEnabled();
  await page.keyboard.press("Tab");
  await expect(tab).toBeFocused();
  expect(fixture.state.reads).toBe(1);
  expect(fixture.state.writes).toEqual([]);
});

test("loading keeps the customer light default despite a dark system and legacy preview", async ({
  page,
}, info) => {
  await installServiceReads(page, "user", "zh-hans");
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  let resume = () => {};
  const hold = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route("**/api/auth/session*", async (route) => {
    await hold;
    await route.fallback();
  });
  try {
    await page.goto(demo + "settings" + query);
    const loader = page.locator(".service-loader");
    await expect(loader).toBeVisible();
    await expect(loader).toHaveCSS("background-color", "rgb(244, 247, 248)");
    await expect(loader.locator(".console-mark svg")).toBeVisible();
    await expect(loader.locator("img")).toHaveCount(0);
    expect(
      await loader
        .locator(".service-emblem")
        .evaluate((el) => getComputedStyle(el, "::before").animationName)
    ).toBe("none");
    await page.screenshot({ path: info.outputPath("loading.png") });
  } finally {
    resume();
  }
  await expect(page.locator(".settings-profile")).toBeVisible();
  await expect(page.locator(".theme-select-trigger")).toBeVisible();
  await expect(page.locator(".theme-select-trigger")).toContainText("浅色");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
});
