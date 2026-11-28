import { expect, it } from "vitest";
import i18n, { en, es } from "./i18n";

it("keeps every translated key and interpolation available in both languages", () => {
  expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort());
  for (const key of Object.keys(es) as (keyof typeof es)[]) {
    expect(en[key].length).toBeGreaterThan(0);
    expect(en[key].match(/{{.*?}}/g) ?? []).toEqual(
      es[key].match(/{{.*?}}/g) ?? [],
    );
  }
});

it("switches labels and correctly interpolates a table and order confirmation", async () => {
  await i18n.changeLanguage("en");
  expect(i18n.t("orders")).toBe("Orders");
  expect(i18n.t("table", { number: 3 })).toBe("Table 3");
  await i18n.changeLanguage("es");
  expect(i18n.t("orders")).toBe("Pedidos");
  expect(i18n.t("orderSaved", { id: 12 })).toBe(
    "Pedido #12 enviado a preparación.",
  );
});

it("localizes V2 persisted evidence, security warnings, and conflict guidance", async () => {
  for (const language of ["es", "en"]) {
    await i18n.changeLanguage(language);
    for (const key of [
      "movements",
      "cancelled",
      "conflict",
      "savedEvidence",
      "aiUnavailable",
      "noAiReview",
      "metricsHelp",
      "accounts",
      "backupWarning",
      "passwordRule",
      "helpLocal",
    ]) {
      expect(i18n.t(key)).not.toBe(key);
      expect(i18n.t(key).length).toBeGreaterThan(5);
    }
    expect(i18n.t("orderRecovered", { id: 42 })).toContain("42");
  }
});

it("localizes compact role workspaces and ledger safety decisions", async () => {
  for (const language of ["es", "en"]) {
    await i18n.changeLanguage(language);
    for (const key of [
      "closePanel",
      "assets",
      "maintenanceTab",
      "incidents",
      "incidentStockWarning",
      "chooseEffect",
      "ownScope",
      "adminCashOnly",
      "cashConflict",
    ])
      expect(i18n.t(key)).not.toBe(key);
  }
});
