export const MAX_CENTAVOS = 100_000_000_000;

export function parseWholeQuantity(value: string): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const quantity = Number(value);
  return Number.isSafeInteger(quantity) &&
    quantity > 0 &&
    quantity <= 1_000_000_000
    ? quantity
    : null;
}

// Parse decimal text rather than rounding a binary floating point amount.
export function parseCentavos(value: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const whole = Number(match[1]);
  if (!Number.isSafeInteger(whole) || whole > MAX_CENTAVOS / 100) return null;
  const amount = whole * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return amount <= MAX_CENTAVOS ? amount : null;
}

export function validRequestQuantity(value: string, unit: string): boolean {
  if (!/^\d+(?:[.,]\d+)?$/.test(value.trim())) return false;
  const number = Number(value.replace(",", "."));
  const discrete =
    /^(u|un|und|unid|unidad|unidades|unit|units|pieza|piezas)$/i.test(unit);
  return (
    Number.isFinite(number) &&
    number > 0 &&
    (!discrete || Number.isInteger(number))
  );
}

export type CashIntent = { signature: string; id: string };
export function reconcileCashIntent(
  previous: CashIntent | null,
  payload: unknown[],
  uuid: () => string = () => crypto.randomUUID(),
): CashIntent {
  const signature = JSON.stringify(payload);
  return previous?.signature === signature
    ? previous
    : { signature, id: uuid() };
}
