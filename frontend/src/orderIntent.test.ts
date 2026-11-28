import { describe, expect, it } from "vitest";
import { reconcileIntent } from "./orderIntent";

describe("order request intent", () => {
  it("keeps the same key for retry and equivalent cart ordering", () => {
    let n = 0;
    const uuid = () => `request-${++n}`;
    const first = reconcileIntent(null, { b: 2, a: 1 }, "Mesa 1", uuid);
    expect(reconcileIntent(first, { a: 1, b: 2 }, "Mesa 1", uuid)).toBe(first);
    expect(n).toBe(1);
  });
  it("rotates on actual cart and location changes and resets after success", () => {
    let n = 0;
    const uuid = () => `request-${++n}`;
    const first = reconcileIntent(null, { a: 1 }, "Mesa 1", uuid);
    const changed = reconcileIntent(first, { a: 2 }, "Mesa 1", uuid);
    const moved = reconcileIntent(changed, { a: 2 }, "Para llevar", uuid);
    expect([first.id, changed.id, moved.id]).toEqual([
      "request-1",
      "request-2",
      "request-3",
    ]);
    const returned = reconcileIntent(moved, { a: 1 }, "Mesa 1", uuid);
    expect(returned.id).toBe("request-4");
    expect(reconcileIntent(null, { a: 1 }, "Mesa 1", uuid).id).toBe(
      "request-5",
    );
  });
  it("includes cash or QR in payment intent while preserving retries", () => {
    let n = 0;
    const uuid = () => `payment-${++n}`;
    const cash = reconcileIntent(null, { a: 1 }, "Mesa 1", uuid, "cash");
    expect(reconcileIntent(cash, { a: 1 }, "Mesa 1", uuid, "cash")).toBe(cash);
    const qr = reconcileIntent(cash, { a: 1 }, "Mesa 1", uuid, "qr");
    expect(qr.id).not.toBe(cash.id);
    expect(reconcileIntent(qr, { a: 1 }, "Mesa 1", uuid, "cash").id).toBe(
      "payment-3",
    );
  });
});
