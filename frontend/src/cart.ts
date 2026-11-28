import type { Product } from "./types";
export type Cart = Record<string, number>;

export function changeQuantity(cart: Cart, id: string, change: number): Cart {
  const next = { ...cart };
  const quantity = Math.max(0, Math.min(100, (next[id] ?? 0) + change));
  if (quantity === 0) delete next[id];
  else next[id] = quantity;
  return next;
}

export function cartTotal(
  cart: Cart,
  products: Pick<Product, "id" | "price">[],
): number {
  return products.reduce(
    (total, product) => total + product.price * (cart[product.id] ?? 0),
    0,
  );
}

export function packagingUnits(
  cart: Cart,
  products: Pick<Product, "id" | "area">[],
  location: string,
): number {
  return location === "Para llevar"
    ? products
        .filter((product) => product.area === "Cocina")
        .reduce((sum, product) => sum + (cart[product.id] ?? 0), 0)
    : 0;
}
