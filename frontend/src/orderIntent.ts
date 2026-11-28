import type { Cart } from "./cart";
import type { PaymentMethod } from "./types";

export type OrderIntent = { signature: string; id: string };

// Call on an actual cart/location edit or submit, never during rendering.
export function reconcileIntent(
  previous: OrderIntent | null,
  cart: Cart,
  location: string,
  uuid: () => string = () => crypto.randomUUID(),
  paymentMethod?: PaymentMethod,
): OrderIntent {
  const signature = JSON.stringify([
    location,
    Object.entries(cart).sort(([a], [b]) => a.localeCompare(b)),
    ...(paymentMethod ? [paymentMethod] : []),
  ]);
  return previous?.signature === signature
    ? previous
    : { signature, id: uuid() };
}
