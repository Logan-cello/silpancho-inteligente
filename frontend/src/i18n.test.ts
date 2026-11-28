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
