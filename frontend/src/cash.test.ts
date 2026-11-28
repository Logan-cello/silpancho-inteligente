import { describe, expect, it } from "vitest";
import {
  parseCentavos,
  parseWholeQuantity,
  validRequestQuantity,
  reconcileCashIntent,
} from "./cashAmounts";

describe("exact cash entry", () => {
  it("accepts bounded whole asset counts without exponent or decimal coercion", () => {
    expect(parseWholeQuantity("2")).toBe(2);
    expect(parseWholeQuantity("1000000000")).toBe(1000000000);
    for (const value of [
      "0",
      "-1",
      "1.5",
      "2.0",
      "1e2",
      "1000000001",
      "Infinity",
      "",
    ])
      expect(parseWholeQuantity(value)).toBeNull();
  });
  it("converts decimal bolivianos to integer centavos without rounding", () => {
    expect(parseCentavos("200")).toBe(20000);
    expect(parseCentavos("0.29")).toBe(29);
    expect(parseCentavos(" 207,01 ")).toBe(20701);
    expect(parseCentavos("1000000000.00")).toBe(100000000000);
    expect(parseCentavos("0")).toBe(0);
    for (const value of [
      "",
      "-1",
      "+2",
      ".5",
      "1.001",
      "1e3",
      "NaN",
      "1,000.00",
      "1000000000.01",
    ])
      expect(parseCentavos(value)).toBeNull();
  });
  it("rejects zero outflows and discrete fractions", () => {
    expect(validRequestQuantity("0", "kg")).toBe(false);
    expect(validRequestQuantity("1.5", "kg")).toBe(true);
    expect(validRequestQuantity("1.5", "unidad")).toBe(false);
    expect(validRequestQuantity("1.5", "unid")).toBe(false);
    expect(validRequestQuantity("2", "unidad")).toBe(true);
    expect(validRequestQuantity("Infinity", "kg")).toBe(false);
    expect(validRequestQuantity("1e2", "kg")).toBe(false);
  });
  it("preserves movement retry keys and rotates changed intent", () => {
    let n = 0;
    const uuid = () => `cash-${++n}`;
    const a = reconcileCashIntent(null, [1, "expense", 2900, "Gas"], uuid);
    expect(reconcileCashIntent(a, [1, "expense", 2900, "Gas"], uuid)).toBe(a);
    expect(reconcileCashIntent(a, [1, "expense", 3000, "Gas"], uuid).id).toBe(
      "cash-2",
    );
    expect(reconcileCashIntent(a, [2, "expense", 2900, "Gas"], uuid).id).toBe(
      "cash-3",
    );
  });
});
