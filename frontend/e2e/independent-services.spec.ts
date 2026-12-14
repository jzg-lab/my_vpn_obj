import { expect, test, type Page } from "@playwright/test";

const adminUrl = (route: string) => `/demo/runtime/admin/${route}?theme_preview=dark`;
async function select(page: Page, label: string, value: string) {
  await page.getByRole("button", { name: label, exact: true }).click();
  const option = page.getByRole("option", { name: value, exact: true });
  await option.click();
  await expect(page.locator(".admin-select-content")).toHaveCount(0);
  await expect(page.getByRole("button", { name: label, exact: true })).toContainText(value);
}

for (const width of [1440, 390]) {
  test(`independent plan editing preserves type, price and monthly terms at ${width}px`, async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(adminUrl("service-plans") + "&plans_view=table");
    await expect(page.getByRole("cell", { name: "Demo total", exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Новый тариф", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Название тарифа", { exact: true }).fill("Custom monthly");
    await select(page, "Тип ресурса", "Выделенный IP");
    await select(page, "Правило учёта трафика", "Ежемесячный лимит");
    await dialog.getByLabel(/^Лимит \(ГиБ\)/).fill("25.5");
    await dialog.getByLabel("Срок (дни)", { exact: true }).fill("365");
    await dialog.getByLabel("Цена", { exact: true }).fill("39.90");
    await dialog.getByLabel(/^Пул ресурсов/).fill("demo");
    await dialog.screenshot({ path: testInfo.outputPath(`plan-form-${width}.png`) });
    expect(
      await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)
    ).toBeLessThanOrEqual(2);
    await dialog.getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const row = page.locator("tbody tr").filter({ hasText: "Custom monthly" });
    await expect(row).toContainText("25.5 GiB");
    await expect(row).toContainText("39.90 CNY");
    await row.getByRole("button", { name: "Изменить тариф" }).click();
    await expect(dialog.getByLabel(/^Лимит \(ГиБ\)/)).toHaveValue("25.5");
    await expect(dialog.getByRole("button", { name: "Тип ресурса" })).toContainText(
      "Выделенный IP"
    );
    await dialog.getByLabel("Цена", { exact: true }).fill("49.90");
    await dialog.getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(row).toContainText("Версия 2");
    await expect(row).toContainText("49.90 CNY");
    await page.screenshot({ path: testInfo.outputPath(`plan-list-${width}.png`), fullPage: true });
    expect(errors).toEqual([]);
  });
  test(`service plan keeps one selected squad after save and reopen at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(adminUrl("service-plans") + "&plans_view=table");
    await page.getByRole("button", { name: "Новый тариф", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Название тарифа", { exact: true }).fill("Two squad plan");
    await dialog.getByLabel(/^Лимит \(ГиБ\)/).fill("10");
    await dialog.getByLabel("Срок (дни)", { exact: true }).fill("30");
    await dialog.getByLabel("Цена", { exact: true }).fill("10.00");
    await dialog.getByRole("checkbox", { name: "Base RU", exact: true }).click();
    await dialog.getByRole("checkbox", { name: "Base EU", exact: true }).click();
    await dialog.getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(dialog).toHaveCount(0);

    const row = page.locator("tbody tr").filter({ hasText: "Two squad plan" });
    await row.getByRole("button", { name: "Изменить тариф" }).click();
    const editDialog = page.getByRole("dialog");
    const removeSquad = editDialog.getByRole("checkbox", { name: "Base EU", exact: true });
    await expect(removeSquad).toHaveAttribute("data-state", "checked");
    await removeSquad.click();
    await editDialog.getByRole("button", { name: "Проверить изменения тарифа" }).click();
    await expect(editDialog).toContainText("Убрать группы Base EU");
    await editDialog.getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(editDialog).toHaveCount(0);

    await row.getByRole("button", { name: "Изменить тариф" }).click();
    const reopenedDialog = page.getByRole("dialog");
    await expect(
      reopenedDialog.getByRole("checkbox", { name: "Base RU", exact: true })
    ).toHaveAttribute("data-state", "checked");
    await expect(
      reopenedDialog.getByRole("checkbox", { name: "Base EU", exact: true })
    ).toHaveAttribute("data-state", "unchecked");
  });

  test(`repeat activation renews the existing service at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(adminUrl("users"));
    await page.locator("tr[data-user-id]").first().click();
    await page.setViewportSize({ width, height: 1000 });
    const services = page.getByRole("region", { name: "Независимые услуги" });
    await expect(services).toBeVisible();
    await expect(services).toContainText("Независимых услуг пока нет.");
    for (let count = 1; count <= 2; count++) {
      await services.getByRole("button", { name: "Подключить услугу", exact: true }).click();
      const dialog = page.getByRole("dialog");
      const submit = dialog.getByRole("button", { name: "Подключить услугу", exact: true });
      await expect(submit).toBeDisabled();
      await select(page, "Выберите тариф", "Demo total");
      const preflight = dialog.getByRole("region", { name: "Проверка перед активацией" });
      if (count === 1) {
        await expect(preflight).toContainText("Можно создать запись услуги, ожидающей выдачи.");
        await expect(preflight).toContainText("Готовность ресурсов: Неизвестно");
        await expect(preflight).toContainText("Готовность к выдаче не подтверждена");
        await expect(submit).toBeEnabled();
        await submit.click();
      } else {
        await expect(preflight).toHaveCount(0);
        await dialog.getByRole("button", { name: "Продлить", exact: true }).click();
      }
      await expect(dialog).toHaveCount(0);
      await expect(services.locator("tbody tr")).toHaveCount(1);
    }
    await services.locator(":scope > details:not([data-customer-relations]) > summary").click();
    const serviceRows = services.locator("tbody");
    await expect(serviceRows.getByText("Подключение услуги", { exact: true })).toHaveCount(1);
    await expect(serviceRows.getByText("Неизвестно", { exact: true })).toHaveCount(1);
    await expect(serviceRows.getByText("100 GiB", { exact: true })).toHaveCount(0);
    await services.getByRole("button", { name: "История", exact: true }).first().click();
    const historyDialog = page.getByRole("dialog");
    await expect(historyDialog.locator("tbody tr")).toHaveCount(2);
    await expect(historyDialog).toContainText("29.90 CNY");
    await expect(historyDialog).toContainText("Demo total");
    await page.keyboard.press("Escape");
    await expect(historyDialog).toHaveCount(0);
    const badges = services.locator(".service-status");
    for (const badge of await badges.all()) {
      const bounds = await badge.evaluate((node) => {
        const box = node.getBoundingClientRect();
        const parent = node.parentElement!.getBoundingClientRect();
        return { width: box.width, available: parent.width };
      });
      expect(bounds.width).toBeLessThanOrEqual(bounds.available + 1);
    }
    await services.screenshot({ path: testInfo.outputPath(`renewed-service-${width}.png`) });
    expect(
      await services.evaluate((node) => node.scrollWidth - node.clientWidth)
    ).toBeLessThanOrEqual(2);
  });

  test(`exit registration stays explicitly unverified at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(adminUrl("dedicated-exits") + "&exits_view=table");
    await expect(page.getByRole("cell", { name: /192\.0\.2\.10/ })).toBeVisible();
    await expect(page.getByRole("cell", { name: /Не проверен/ })).toBeVisible();
    await page.getByRole("button", { name: "Добавить выход", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Название ресурса", { exact: true }).fill("New exclusive exit");
    await dialog.getByLabel("IP-адрес выхода", { exact: true }).fill("192.0.2.11");
    await dialog.getByLabel("Пул ресурсов", { exact: true }).fill("demo");
    await dialog.getByRole("button", { name: "Группа выделенного выхода", exact: true }).click();
    await page.getByRole("option").first().click();
    await expect(page.locator(".admin-select-content")).toHaveCount(0);
    await dialog.screenshot({ path: testInfo.outputPath(`exit-form-${width}.png`) });
    await dialog.getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const row = page.locator("tbody tr").filter({ hasText: "192.0.2.11" });
    await expect(row).toContainText("Не проверен");
    await expect(row).toContainText("Свободен");
  });
}
