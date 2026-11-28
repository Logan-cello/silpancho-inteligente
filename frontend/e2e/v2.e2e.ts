import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const bootstrapPassword = "Local-e2e-test-123456!";
async function login(
  page: Page,
  username = "admin",
  password = bootstrapPassword,
) {
  await page.goto("/");
  await page.locator("#username").fill(username);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Entrar al restaurante" }).click();
  await expect(page.locator(".sidebar")).toBeVisible();
  if (username === "admin" || username === "cashier") {
    const auth = await headers(page);
    const current = await (
      await page.request.get("/api/cash/current", { headers: auth })
    ).json();
    if (!current)
      expect(
        (
          await page.request.post("/api/cash/sessions", {
            headers: auth,
            data: {
              opening_centavos: 0,
              reason: "Isolated V2 browser fixture",
            },
          })
        ).status(),
      ).toBe(201);
  }
}
async function headers(page: Page) {
  const token = await page.evaluate(
    () =>
      JSON.parse(sessionStorage.getItem("el-valle-session") || "null")
        ?.access_token,
  );
  return { Authorization: `Bearer ${token}` };
}
async function inventory(page: Page) {
  const response = await page.request.get("/api/inventory", {
    headers: await headers(page),
  });
  expect(response.status()).toBe(200);
  return response.json();
}

test("V2 movements, ambiguous retry, exactly-once cancellation and honest unavailable evidence", async ({
  page,
}) => {
  test.setTimeout(90000);
  await login(page);
  const before = await inventory(page);
  const beefBefore = before.find(
    (i: { id: string }) => i.id === "INS-01",
  ).stock;
  await page.goto("/inventory");
  await expect(
    page.getByRole("heading", {
      name: "Movimientos de inventario",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Insumo", exact: true })
    .selectOption("INS-01");
  await page
    .getByRole("combobox", { name: "Tipo de movimiento", exact: true })
    .selectOption("purchase");
  await page.getByRole("spinbutton", { name: /^Cantidad/ }).fill("100");
  await page
    .getByLabel("Costo por unidad (opcional)", { exact: true })
    .fill("0.06");
  await page
    .getByLabel("Motivo", { exact: true })
    .fill("Compra de referencia V2");
  let responsePromise = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/movements") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  expect((await responsePromise).ok()).toBe(true);
  await expect(page.getByRole("spinbutton", { name: /^Cantidad/ })).toHaveValue(
    "",
  );
  await page
    .getByRole("combobox", { name: "Tipo de movimiento", exact: true })
    .selectOption("waste");
  await page.getByRole("spinbutton", { name: /^Cantidad/ }).fill("25");
  await page
    .getByLabel("Motivo", { exact: true })
    .fill("Merma de referencia V2");
  responsePromise = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/movements") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  expect((await responsePromise).ok()).toBe(true);
  const afterMovement = await inventory(page);
  expect(
    afterMovement.find((i: { id: string }) => i.id === "INS-01"),
  ).toMatchObject({ stock: beefBefore + 75, cost: 0.06 });
  await expect(page.locator(".main-content")).toContainText(
    "Merma de referencia V2",
  );

  await page.goto("/orders");
  await expect(page.locator(".product-card")).toHaveCount(5);
  await page.locator("#location").selectOption("Para llevar");
  await page.locator(".product-card").first().locator(".add-product").click();
  await page.locator("#payment-confirm").check();
  let firstRequestId = "";
  let createdId = 0;
  let loseResponse = true;
  await page.route("**/api/orders", async (route) => {
    if (route.request().method() === "POST" && loseResponse) {
      loseResponse = false;
      firstRequestId = route.request().postDataJSON().request_id;
      const upstream = await route.fetch();
      expect(upstream.status()).toBe(201);
      createdId = (await upstream.json()).id;
      // The server commits, but the client loses the response; retry must replay.
      await route.abort("failed");
    } else await route.continue();
  });
  await page
    .getByRole("button", { name: "Enviar a preparación", exact: true })
    .click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: /conexión|servidor|conectar|network/i })
      .first(),
  ).toBeVisible();
  expect(firstRequestId).toBeTruthy();
  await expect(page.locator(".count-pill")).toHaveText("1");
  const afterFirst = await inventory(page);
  const retryResponse = page.waitForResponse(
    (r) => r.url().endsWith("/api/orders") && r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Enviar a preparación", exact: true })
    .click();
  const replay = await retryResponse;
  expect(replay.status()).toBe(200);
  expect(replay.request().postDataJSON().request_id).toBe(firstRequestId);
  expect(await replay.json()).toMatchObject({ id: createdId, replayed: true });
  await expect(page.locator(".count-pill")).toHaveText("0");
  expect(await inventory(page)).toEqual(afterFirst);
  await page.locator("#orders-history-tab").click();
  const order = page
    .locator("article")
    .filter({ hasText: new RegExp(`#0*${createdId}\\b`) });
  await expect(order).toHaveCount(1);
  await order
    .getByRole("button", { name: "Cancelar pedido completo", exact: true })
    .click();
  await order
    .locator(`#cancel-reason-${createdId}`)
    .fill("Pedido cancelado antes de preparar");
  const cancelled = page.waitForResponse((r) =>
    r.url().endsWith(`/api/orders/${createdId}/cancel`),
  );
  await order
    .getByRole("button", { name: "Confirmar cancelación", exact: true })
    .click();
  expect((await cancelled).status()).toBe(200);
  await expect(order).toContainText("Cancelado");
  expect(await inventory(page)).toEqual(afterMovement);
  const duplicateCancel = await page.request.post(
    `/api/orders/${createdId}/cancel`,
    {
      headers: await headers(page),
      data: { reason: "Second request must not restore again" },
    },
  );
  expect(duplicateCancel.status()).toBe(409);
  expect(await inventory(page)).toEqual(afterMovement);

  await page.goto("/insights");
  const evaluationResponse = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/evaluations") && r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Guardar comparación con Groq", exact: true })
    .click();
  const saved = await evaluationResponse;
  expect(saved.status()).toBe(201);
  expect(await saved.json()).toMatchObject({
    status: "unavailable",
    advice: null,
    decision: "pending",
  });
  await expect(page.locator(".main-content")).toContainText(
    "IA no disponible · no es un resultado exitoso",
  );
  await expect(
    page.getByRole("button", { name: "Guardar revisión humana", exact: true }),
  ).toHaveCount(0);
  const metrics = await (
    await page.request.get("/api/evaluations/metrics", {
      headers: await headers(page),
    })
  ).json();
  expect(metrics).toMatchObject({
    attempts: 1,
    successes: 0,
    unavailable: 1,
    reviewed: 0,
    acceptance_rate: null,
  });
  await page.screenshot({
    path: "test-results/v2-evidence-unavailable.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Saved comparisons", exact: true }),
  ).toBeVisible();
});

test("V2 individual account, sensitive backup and password revocation", async ({
  page,
  browser,
}) => {
  await login(page);
  await page.goto("/accounts");
  const create = page.locator("section.panel").filter({
    has: page.getByRole("heading", {
      name: "Crear cuenta individual",
      exact: true,
    }),
  });
  await create.getByLabel("Usuario", { exact: true }).fill("operator-v2");
  await create
    .getByLabel("Contraseña", { exact: true })
    .fill("Individual-v2-tests-123!");
  await create
    .getByRole("combobox", { name: "Rol", exact: true })
    .selectOption("cashier");
  const created = page.waitForResponse(
    (r) => r.url().endsWith("/api/users") && r.request().method() === "POST",
  );
  await create
    .getByRole("button", { name: "Crear cuenta individual", exact: true })
    .click();
  expect((await created).status()).toBe(201);
  await expect(
    page.getByRole("row").filter({ hasText: "operator-v2" }),
  ).toBeVisible();
  await page
    .getByLabel("Entiendo que descargaré un archivo sensible en este equipo.", {
      exact: true,
    })
    .check();
  const downloadPromise = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Descargar copia SQLite", exact: true })
    .click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("el-valle-backup.sqlite3");
  const downloadPath = await download.path();
  expect(downloadPath).toBeTruthy();
  expect(readFileSync(downloadPath!).subarray(0, 16).toString()).toBe(
    "SQLite format 3\0",
  );

  const operatorContext = await browser.newContext({
    baseURL: "http://127.0.0.1:5174",
  });
  const operator = await operatorContext.newPage();
  await login(operator, "operator-v2", "Individual-v2-tests-123!");
  const oldHeaders = await headers(operator);
  expect(
    (
      await operator.request.get("/api/backup", { headers: oldHeaders })
    ).status(),
  ).toBe(403);
  await operator.goto("/accounts");
  await operator
    .getByLabel("Contraseña actual", { exact: true })
    .fill("Individual-v2-tests-123!");
  await operator
    .getByLabel("Nueva contraseña", { exact: true })
    .fill("Changed-v2-tests-456!");
  await operator
    .getByLabel("Confirmar nueva contraseña", { exact: true })
    .fill("Changed-v2-tests-456!");
  await operator
    .getByRole("button", { name: "Cambiar mi contraseña", exact: true })
    .click();
  await expect(operator.locator("#username")).toBeVisible();
  expect(
    (await page.request.get("/api/products", { headers: oldHeaders })).status(),
  ).toBe(401);
  await login(operator, "operator-v2", "Changed-v2-tests-456!");
  await expect(operator.locator(".sidebar")).toContainText("operator-v2");
  await operatorContext.close();
});

test("V2 review UI contract uses an explicitly synthetic successful comparison", async ({
  page,
}) => {
  await login(page);
  const originalInventory = await inventory(page);
  const baseline = await (
    await page.request.get("/api/recommendation/baseline?language=es", {
      headers: await headers(page),
    })
  ).json();
  const evaluation = {
    id: 9001,
    status: "success",
    language: "es",
    context_hash:
      "synthetic-playwright-contract-fixture-not-a-live-model-result",
    baseline,
    advice: {
      summary: "Respuesta sintética exclusiva de prueba automatizada",
      actions: ["No aplicar acciones; esta respuesta es una fixture de UI."],
    },
    latency_ms: 125,
    decision: "pending",
    rating: null as number | null,
    notes: null as string | null,
    reviewed_by: null as string | null,
    created_at: "2026-11-28 12:00:00",
  };
  await page.route("**/api/evaluations", (route) =>
    route.fulfill({ json: [evaluation] }),
  );
  await page.route("**/api/evaluations/metrics", (route) =>
    route.fulfill({
      json: {
        attempts: 1,
        successes: 1,
        unavailable: 0,
        reviewed: evaluation.rating === null ? 0 : 1,
        accepted: evaluation.rating === null ? 0 : 1,
        rejected: 0,
        average_latency_ms: 125,
        acceptance_rate: evaluation.rating === null ? null : 100,
      },
    }),
  );
  await page.route("**/api/evaluations/9001/review", async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      decision: "accepted",
      rating: 4,
      notes: "Revisión sintética, no evidencia real del modelo",
    });
    evaluation.decision = "accepted";
    evaluation.rating = 4;
    evaluation.notes = "Revisión sintética, no evidencia real del modelo";
    evaluation.reviewed_by = "admin";
    await route.fulfill({
      json: {
        id: evaluation.id,
        decision: evaluation.decision,
        rating: evaluation.rating,
        notes: evaluation.notes,
        reviewed_by: evaluation.reviewed_by,
      },
    });
  });
  await page.goto("/insights");
  await expect(page.locator(".main-content")).toContainText(
    "Respuesta sintética exclusiva de prueba automatizada",
  );
  await page.locator("details.evaluation-record summary").click();
  await expect(
    page.getByText("Respuesta sintética exclusiva de prueba automatizada", {
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Decisión", exact: true })
    .selectOption("accepted");
  await page.getByLabel("Valoración (1–5)", { exact: true }).fill("4");
  await page
    .getByLabel("Notas de revisión", { exact: true })
    .fill("Revisión sintética, no evidencia real del modelo");
  await page
    .getByRole("button", { name: "Guardar revisión humana", exact: true })
    .click();
  await expect(page.locator(".saved-review")).toContainText("4/5");
  expect(await inventory(page)).toEqual(originalInventory);
});
