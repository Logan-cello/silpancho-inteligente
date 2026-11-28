import { test, expect, type Page } from "@playwright/test";

async function login(page: Page, user = "admin") {
  await page.goto("/");
  await page.locator("#username").fill(user);
  await page.locator("#password").fill("Local-e2e-test-123456!");
  let responsePromise = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/auth/login") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Entrar al restaurante" }).click();
  const response = await responsePromise;
  if (response.status() === 429) {
    await page.waitForTimeout(
      Number(response.headers()["retry-after"] || 60) * 1000,
    );
    responsePromise = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/auth/login") && r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Entrar al restaurante" }).click();
    expect((await responsePromise).status()).toBe(200);
  } else expect(response.status()).toBe(200);
  await expect(page.locator(".sidebar")).toBeVisible();
}
async function auth(page: Page) {
  const token = await page.evaluate(
    () =>
      JSON.parse(sessionStorage.getItem("el-valle-session") || "null")
        ?.access_token,
  );
  return { Authorization: `Bearer ${token}` };
}

test("cash day separates recorded QR, physical cash, closing shortage and later refunds", async ({
  page,
}) => {
  test.setTimeout(150000);
  await login(page);
  const headers = await auth(page);
  const current = await (
    await page.request.get("/api/cash/current", { headers })
  ).json();
  if (current)
    expect(
      (
        await page.request.post(`/api/cash/sessions/${current.id}/close`, {
          headers,
          data: {
            counted_centavos: current.expected_cash_centavos,
            reason: "Close preceding isolated test session",
          },
        })
      ).ok(),
    ).toBeTruthy();
  await page.goto("/orders");
  await expect(
    page.getByRole("button", { name: "Enviar a preparación", exact: true }),
  ).toBeDisabled();
  await page.goto("/cash");
  await page.locator("#cash-open-action").click();
  await page.locator("#cash-opening").fill("200");
  await page
    .locator("#opening-reason")
    .fill("Fondo inicial de jornada de prueba");
  const opened = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/cash/sessions") && r.request().method() === "POST",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Abrir caja", exact: true })
    .click();
  const session = await (await opened).json();
  expect(session.opening_centavos).toBe(20000);
  const orders: number[] = [];
  for (const [index, method] of [
    [0, "cash"],
    [4, "qr"],
  ] as const) {
    await page.goto("/orders");
    await expect(page.locator(".product-card")).toHaveCount(5);
    await page
      .locator(".product-card")
      .nth(index)
      .locator(".add-product")
      .click();
    await page.locator("#payment-method").selectOption(method);
    await page.locator("#payment-confirm").check();
    const placed = page.waitForResponse(
      (r) => r.url().endsWith("/api/orders") && r.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Enviar a preparación", exact: true })
      .click();
    const response = await placed;
    expect(response.status()).toBe(201);
    const result = await response.json();
    expect(result.payment_status).toBe("paid");
    expect(result.payment_method).toBe(method);
    orders.push(result.id);
    await expect(page.locator(".count-pill")).toHaveText("0");
  }
  await page.goto("/cash");
  await page.locator("#cash-movement-action").click();
  await page.locator("#movement-kind").selectOption("expense");
  await page.locator("#movement-amount").fill("20");
  await page
    .locator("#movement-reason")
    .fill("Compra urgente de prueba, solo dinero");
  const moved = page.waitForResponse(
    (r) =>
      r.url().endsWith(`/api/cash/sessions/${session.id}/movements`) &&
      r.request().method() === "POST",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Registrar movimiento", exact: true })
    .click();
  expect((await moved).ok()).toBeTruthy();
  const report = await (
    await page.request.get("/api/cash/current", { headers })
  ).json();
  expect(report).toMatchObject({
    cash_collected_centavos: 2800,
    qr_collected_centavos: 800,
    expected_cash_centavos: 20800,
    qr_net_centavos: 800,
  });
  await page.locator("#cash-close-action").click();
  await page.locator("#cash-counted").fill("207");
  await page
    .locator("#closing-reason")
    .fill("Falta un boliviano, informado al administrador");
  const closed = page.waitForResponse((r) =>
    r.url().endsWith(`/api/cash/sessions/${session.id}/close`),
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cerrar y guardar arqueo", exact: true })
    .click();
  expect(await (await closed).json()).toMatchObject({
    status: "closed",
    counted_centavos: 20700,
    difference_centavos: -100,
  });
  const frozen = await (
    await page.request.get(`/api/cash/sessions/${session.id}`, { headers })
  ).json();
  expect(
    (
      await page.request.post("/api/cash/sessions", {
        headers,
        data: { opening_centavos: 20700, reason: "Entrega de turno siguiente" },
      })
    ).status(),
  ).toBe(201);
  const inventory = await (
    await page.request.get("/api/inventory", { headers })
  ).json();
  expect(
    (
      await page.request.post(`/api/orders/${orders[1]}/refund`, {
        headers,
        data: { reason: "Devolución QR de venta del turno anterior" },
      })
    ).ok(),
  ).toBeTruthy();
  const next = await (
    await page.request.get("/api/cash/current", { headers })
  ).json();
  expect(next).toMatchObject({
    expected_cash_centavos: 20700,
    qr_refunded_centavos: 800,
    qr_net_centavos: -800,
  });
  expect(
    await (
      await page.request.get(`/api/cash/sessions/${session.id}`, { headers })
    ).json(),
  ).toEqual(frozen);
  expect(
    await (await page.request.get("/api/inventory", { headers })).json(),
  ).toEqual(inventory);
  expect(
    (
      await page.request.post(`/api/orders/${orders[1]}/refund`, {
        headers,
        data: { reason: "No duplicar" },
      })
    ).status(),
  ).toBe(409);
  await page.goto("/cash");
  await page.screenshot({
    path: "test-results/cashday-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "English", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("station requests, incident approval and asset custody stay separate from cash and food stock", async ({
  page,
  browser,
}) => {
  test.setTimeout(150000);
  await login(page);
  const headers = await auth(page);
  const stockBefore = await (
    await page.request.get("/api/inventory", { headers })
  ).json();
  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await login(staff, "kitchen");
  const staffHeaders = await auth(staff);
  expect(
    (
      await staff.request.get("/api/cash/sessions", { headers: staffHeaders })
    ).status(),
  ).toBe(403);
  expect(
    (
      await staff.request.get("/api/assets", { headers: staffHeaders })
    ).status(),
  ).toBe(403);
  await staff.goto("/replenishment");
  await staff.locator("#request-create-action").click();
  await staff.locator("#request-ingredient").selectOption("INS-10");
  await staff.locator("#request-quantity").fill("200");
  await staff.locator("#request-priority").selectOption("urgent");
  await staff
    .locator("#request-reason")
    .fill("Aceite para siguiente turno de cocina");
  const requested = staff.waitForResponse(
    (r) =>
      r.url().endsWith("/api/replenishment/requests") &&
      r.request().method() === "POST",
  );
  await staff
    .getByRole("dialog")
    .locator("button[type=submit],button.btn-primary")
    .last()
    .click();
  const request = await (await requested).json();
  expect(request.station).toBe("kitchen");
  await page.goto("/replenishment");
  const card = page
    .locator("article")
    .filter({ hasText: "Aceite para siguiente turno de cocina" });
  await card.getByRole("button").click();
  await page
    .locator(`#resolution-status-${request.id}`)
    .selectOption("fulfilled");
  await page
    .locator(`#resolution-reason-${request.id}`)
    .fill("Recibido como coordinación, sin entrada automática");
  const resolved = page.waitForResponse((r) =>
    r.url().endsWith(`/requests/${request.id}/resolve`),
  );
  await page.getByRole("dialog").locator("button.btn-primary").click();
  expect((await resolved).ok()).toBeTruthy();
  await staff.goto("/incidents");
  await staff.locator("#incident-create-action").click();
  await staff.locator("#incident-ingredient").selectOption("INS-10");
  await staff.locator("#incident-quantity").fill("10");
  await staff
    .locator("#incident-reason")
    .fill("Derrame de aceite sin reservar, prueba");
  const incidentResponse = staff.waitForResponse(
    (r) =>
      r.url().endsWith("/api/incidents") && r.request().method() === "POST",
  );
  await staff.getByRole("dialog").locator("button.btn-primary").click();
  const incident = await (await incidentResponse).json();
  await page.goto("/incidents");
  await page
    .locator("article")
    .filter({ hasText: "Derrame de aceite sin reservar, prueba" })
    .getByRole("button")
    .click();
  await page.locator("#incident-decision").selectOption("approved");
  await page
    .locator("#incident-stock-effect")
    .selectOption("deduct_unreserved");
  await page
    .locator("#incident-resolution")
    .fill("Pérdida de materia prima validada");
  const approved = page.waitForResponse((r) =>
    r.url().endsWith(`/incidents/${incident.id}/resolve`),
  );
  await page.getByRole("dialog").locator("button.btn-primary").click();
  expect((await approved).ok()).toBeTruthy();
  const after = await (
    await page.request.get("/api/inventory", { headers })
  ).json();
  for (const item of stockBefore)
    expect(after.find((x: { id: string }) => x.id === item.id).stock).toBe(
      item.stock - (item.id === "INS-10" ? 10 : 0),
    );
  await page.goto("/assets");
  await page.locator("#asset-create-action").click();
  await page.locator("#asset-name").fill("Delantal de cocina prueba");
  await page.locator("#asset-category").selectOption("uniform");
  await page.locator("#asset-unit").fill("unidad");
  const created = page.waitForResponse(
    (r) => r.url().endsWith("/api/assets") && r.request().method() === "POST",
  );
  await page.getByRole("dialog").locator("button.btn-primary").click();
  const asset = await (await created).json();
  await page
    .getByRole("button", { name: "Mover unidades", exact: true })
    .first()
    .click();
  await page.locator("#asset-movement-kind").selectOption("receive");
  await page.locator("#asset-quantity").fill("5");
  await page.locator("#asset-reason").fill("Entrega de cinco delantales");
  const received = page.waitForResponse(
    (r) =>
      r.url().endsWith(`/assets/${asset.id}/movements`) &&
      r.request().method() === "POST",
  );
  await page.getByRole("dialog").locator("button.btn-primary").click();
  expect(await (await received).json()).toMatchObject({
    available: 5,
    issued: 0,
  });
  await page.locator("#maintenance-tab").click();
  await page.locator("#maintenance-asset").selectOption(String(asset.id));
  await page.locator("#maintenance-create-action").click();
  await page.locator("#maintenance-status").selectOption("scheduled");
  await page.locator("#maintenance-notes").fill("Revisión semanal de costuras");
  const maintenance = page.waitForResponse(
    (r) =>
      r.url().endsWith(`/assets/${asset.id}/maintenance`) &&
      r.request().method() === "POST",
  );
  await page.getByRole("dialog").locator("button.btn-primary").click();
  expect((await maintenance).status()).toBe(201);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await staffContext.close();
});
