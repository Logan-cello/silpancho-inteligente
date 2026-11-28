import { test, expect, type Page } from "@playwright/test";

async function login(page: Page, user: string) {
  await page.goto("/");
  await page.locator("#username").fill(user);
  await page.locator("#password").fill("Local-e2e-test-123456!");
  await page.getByRole("button", { name: "Entrar al restaurante" }).click();
  await expect(page.locator(".sidebar")).toBeVisible();
  if (user === "admin" || user === "cashier") {
    const token = await page.evaluate(
      () =>
        JSON.parse(sessionStorage.getItem("el-valle-session") || "null")
          ?.access_token,
    );
    const headers = { Authorization: `Bearer ${token}` };
    const current = await (
      await page.request.get("/api/cash/current", { headers })
    ).json();
    if (!current)
      expect(
        (
          await page.request.post("/api/cash/sessions", {
            headers,
            data: {
              opening_centavos: 0,
              reason: "Isolated legacy browser fixture",
            },
          })
        ).status(),
      ).toBe(201);
  }
}

async function order(
  page: Page,
  location: string,
  items: Record<string, number>,
) {
  await page.goto("/orders");
  await expect(page.locator(".product-card")).toHaveCount(5);
  await page.locator("#location").selectOption(location);
  const ids = ["PROD-01", "PROD-02", "PROD-03", "PROD-04", "PROD-05"];
  for (const [id, quantity] of Object.entries(items)) {
    for (let i = 0; i < quantity; i++)
      await page
        .locator(".product-card")
        .nth(ids.indexOf(id))
        .locator(".add-product")
        .click();
  }
  await page.locator("#payment-confirm").check();
  const response = page.waitForResponse(
    (r) => r.url().endsWith("/api/orders") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Enviar a preparación" }).click();
  expect((await response).status()).toBe(201);
  await expect(page.locator(".count-pill")).toHaveText("0");
}

test("official workflow, stations, cost impact, unavailable AI, English and mobile", async ({
  page,
  browser,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page, "admin");
  await page.goto("/inventory");
  const beef = page.locator("tr").filter({ hasText: "INS-01" });
  await beef.getByRole("button", { name: /Editar costo/ }).click();
  await beef.locator("input[type=number]").fill("0.056");
  const costResponse = page.waitForResponse(
    (r) => r.url().includes("/INS-01/cost") && r.request().method() === "PATCH",
  );
  await beef.getByRole("button", { name: "Guardar", exact: true }).click();
  expect((await costResponse).status()).toBe(200);
  await order(page, "Mesa 3", { "PROD-01": 6, "PROD-04": 4 });
  await order(page, "Para llevar", {
    "PROD-01": 4,
    "PROD-03": 4,
    "PROD-05": 2,
  });
  await order(page, "Mesa 1", { "PROD-03": 2, "PROD-04": 2, "PROD-05": 2 });
  const token = await page.evaluate(
    () =>
      JSON.parse(sessionStorage.getItem("el-valle-session") || "null")
        ?.access_token,
  );
  const headers = { Authorization: `Bearer ${token}` };
  const inventoryResponse = await page.request.get("/api/inventory", {
    headers,
  });
  expect(inventoryResponse.status()).toBe(200);
  const inventory = await inventoryResponse.json();
  for (const [id, stock] of [
    ["INS-01", 440],
    ["INS-11", 500],
    ["INS-12", 44],
    ["INS-13", 92],
  ]) {
    expect(inventory.find((i: { id: string }) => i.id === id).stock).toBe(
      stock,
    );
  }
  const dashboard = await (
    await page.request.get("/api/dashboard", { headers })
  ).json();
  expect(dashboard).toMatchObject({
    sales: 504,
    orders: 3,
    items_sold: 26,
    low_stock: 2,
  });
  await page.goto("/");
  await expect(page.locator(".main-content")).toContainText("504");
  await page.screenshot({
    path: "test-results/dashboard-desktop.png",
    fullPage: true,
  });

  const kitchenContext = await browser.newContext();
  const kitchen = await kitchenContext.newPage();
  await login(kitchen, "kitchen");
  await expect(kitchen.locator(".ticket")).toHaveCount(4);
  await kitchen
    .getByRole("button", { name: "Iniciar preparación" })
    .first()
    .click();
  await kitchen.getByRole("button", { name: "Marcar listo" }).first().click();
  await expect(
    kitchen.locator(".station-column").nth(2).locator(".ticket"),
  ).toHaveCount(1);
  await kitchenContext.close();
  const afterStatus = await (
    await page.request.get("/api/inventory", { headers })
  ).json();
  expect(afterStatus).toEqual(inventory);

  await page.goto("/insights");
  await expect(page.locator(".main-content")).toContainText("10,43");
  await page.getByRole("button", { name: "Analizar con Groq" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: /Groq/ }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(page.getByRole("navigation")).toContainText("Costs & AI");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/orders");
  await expect(page.locator(".product-card")).toHaveCount(5);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/orders-mobile.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test("mobile navigation and signout remain available", async ({ page }) => {
  await login(page, "admin");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("link", { name: "Pedidos", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Cerrar sesión", exact: true })
    .click();
  await expect(page.locator("#username")).toBeVisible();
});
