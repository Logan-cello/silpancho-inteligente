export type Role = "admin" | "cashier" | "kitchen" | "bar";
export type Session = {
  access_token: string;
  user: { username: string; role: Role };
};
export type Product = {
  id: string;
  name: string;
  area: "Cocina" | "Barra";
  price: number;
  cost: number;
  margin: number;
};
export type Ingredient = {
  id: string;
  name: string;
  unit: string;
  stock: number;
  minimum: number;
  cost: number;
  low: boolean;
};
export type OrderLine = {
  id: number;
  order_id: number;
  product_id: string;
  name: string;
  location: string;
  quantity: number;
  price: number;
  area: "Cocina" | "Barra";
  status: "pending" | "preparing" | "ready";
  created_at: string;
  cancelled: boolean;
  cancellable: boolean;
  payment_status?: "unrecorded" | "paid" | "refunded";
  payment_method?: PaymentMethod | null;
  paid_centavos?: number;
  cash_session_id?: number | null;
};

export type PaymentMethod = "cash" | "qr";
export type CashMovement = {
  id: number;
  kind: "income" | "expense" | "withdrawal";
  amount_centavos: number;
  reason: string;
  actor: string;
  created_at: string;
};
export type CashSession = {
  id: number;
  status: "open" | "closed";
  opened_by: string;
  opened_at: string;
  opening_centavos: number;
  opening_reason: string;
  closed_by: string | null;
  closed_at: string | null;
  counted_centavos: number | null;
  difference_centavos: number | null;
  closing_reason: string | null;
  cash_collected_centavos: number;
  qr_collected_centavos: number;
  cash_refunded_centavos: number;
  qr_refunded_centavos: number;
  cash_net_centavos: number;
  qr_net_centavos: number;
  income_centavos: number;
  expense_centavos: number;
  withdrawal_centavos: number;
  expected_cash_centavos: number;
  movements: CashMovement[];
};
export type RequestIngredient = { id: string; name: string; unit: string };
export type ReplenishmentRequest = {
  id: number;
  ingredient_id: string;
  name: string;
  unit: string;
  quantity: number;
  station: "kitchen" | "bar";
  priority: "normal" | "urgent";
  reason: string;
  actor: string;
  status: "pending" | "in_progress" | "fulfilled" | "rejected";
  created_at: string;
  updated_at: string;
  resolution_reason: string | null;
  resolved_by: string | null;
};

export type OperationsSummary = {
  date: string;
  scope: "all" | "own";
  orders: number;
  cancelled_orders: number;
  unrecorded_orders: number;
  cash_collected_centavos: number;
  qr_collected_centavos: number;
  cash_refunded_centavos: number;
  qr_refunded_centavos: number;
  cash_net_centavos: number;
  qr_net_centavos: number;
  sessions_opened: number;
  sessions_closed: number;
  closing_difference_centavos: number;
  expense_centavos: number | null;
  withdrawal_centavos: number | null;
  pending_requests: number | null;
  pending_incidents: number | null;
  maintenance_pending: number | null;
};
export type Incident = {
  id: number;
  ingredient_id: string;
  name: string;
  unit: string;
  quantity: number;
  kind: "waste" | "damage";
  station: "kitchen" | "bar";
  priority: "normal" | "urgent";
  reason: string;
  actor: string;
  order_line_id: number | null;
  status: "pending" | "approved" | "rejected";
  stock_effect: "none" | "deduct_unreserved" | null;
  resolution_reason: string | null;
  resolved_by: string | null;
  created_at: string;
  resolved_at: string | null;
};
export type Asset = {
  id: number;
  name: string;
  category: "equipment" | "uniform" | "utensil";
  unit: string;
  available: number;
  issued: number;
  created_at: string;
};
export type AssetMovement = {
  id: number;
  asset_id: number;
  kind: "receive" | "issue" | "return" | "write_off";
  quantity: number;
  reason: string;
  holder: string | null;
  actor: string;
  created_at: string;
};
export type Maintenance = {
  id: number;
  asset_id: number;
  status: "scheduled" | "in_progress" | "completed";
  notes: string;
  actor: string;
  created_at: string;
};
export type Dashboard = {
  sales: number;
  orders: number;
  low_stock: number;
  items_sold: number;
};
export type Recommendation = {
  source: "rules" | "groq";
  summary: string;
  actions: string[];
  requires_review: true;
  products?: (Product & { suggested_price: number })[];
};

export type Movement = {
  id: number;
  ingredient_id: string;
  name: string;
  kind: "opening" | "purchase" | "waste" | "order" | "cancellation";
  quantity: number;
  reason: string;
  actor: string;
  order_id: number | null;
  created_at: string;
};
export type Evaluation = {
  id: number;
  status: "success" | "unavailable";
  language: "es" | "en";
  context_hash: string;
  baseline: Pick<Recommendation, "summary" | "actions" | "products">;
  advice: Pick<Recommendation, "summary" | "actions"> | null;
  latency_ms: number;
  decision: "pending" | "accepted" | "rejected";
  rating: number | null;
  notes: string | null;
  reviewed_by: string | null;
  created_at: string;
};
export type EvaluationMetrics = {
  attempts: number;
  successes: number;
  unavailable: number;
  reviewed: number;
  accepted: number;
  rejected: number;
  average_latency_ms: number | null;
  acceptance_rate: number | null;
};
