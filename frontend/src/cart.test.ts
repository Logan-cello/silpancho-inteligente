import { describe, expect, it } from "vitest";
import { cartTotal, changeQuantity, packagingUnits } from "./cart";

describe("order cart", () => {
  it("adds, subtracts and removes quantities without mutating the previous cart", () => {
    const original = { "PROD-01": 1 };
    expect(changeQuantity(original, "PROD-01", -1)).toEqual({});
    expect(original).toEqual({ "PROD-01": 1 });
    expect(changeQuantity({}, "PROD-01", -1)).toEqual({});
    expect(changeQuantity(original, "PROD-01", 1)).toEqual({ "PROD-01": 2 });
  });
  it("calculates the public menu price independently from packaging stock", () => {
    const products = [
      { id: "PROD-01", price: 28, area: "Cocina" as const },
      { id: "PROD-05", price: 8, area: "Barra" as const },
    ];
    const cart = { "PROD-01": 4, "PROD-05": 2 };
    expect(cartTotal(cart, products)).toBe(128);
    expect(packagingUnits(cart, products, "Para llevar")).toBe(4);
    expect(packagingUnits(cart, products, "Mesa 1")).toBe(0);
  });
  it("matches eight food containers in the official takeout order", () => {
    const products = [
      { id: "PROD-01", area: "Cocina" as const },
      { id: "PROD-03", area: "Cocina" as const },
      { id: "PROD-05", area: "Barra" as const },
    ];
    expect(
      packagingUnits(
        { "PROD-01": 4, "PROD-03": 4, "PROD-05": 2 },
        products,
        "Para llevar",
      ),
    ).toBe(8);
  });
});
