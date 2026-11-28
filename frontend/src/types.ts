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
