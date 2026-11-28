import type { Cart } from "./cart";

export type OrderIntent = { signature: string; id: string };

// Call on an actual cart/location edit or submit, never during rendering.
export function reconcileIntent(
  previous: OrderIntent | null,
  cart: Cart,
  location: string,
  uuid: () => string = () => crypto.randomUUID(),
): OrderIntent {
  const signature = JSON.stringify([
    location,
    Object.entries(cart).sort(([a], [b]) => a.localeCompare(b)),
  ]);
  return previous?.signature === signature
    ? previous
    : { signature, id: uuid() };
}
