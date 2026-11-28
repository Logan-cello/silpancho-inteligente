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
