import OrderHistory from "./OrderHistory";
import { reconcileIntent, type OrderIntent } from "./orderIntent";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  Check,
  Minus,
  Plus,
  ShoppingBag,
  UtensilsCrossed,
} from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "./api";
import { cartTotal, changeQuantity, packagingUnits, type Cart } from "./cart";
import type { Product } from "./types";
import { Empty, ErrorBox, Loading, PageHead, useFormat } from "./ui";

const art: Record<string, string> = {
  "PROD-01": "🍳",
  "PROD-02": "🍽️",
  "PROD-03": "🥪",
  "PROD-04": "🍊",
  "PROD-05": "🥤",
};

export default function OrdersPage() {
  const { t } = useTranslation();
  const { money } = useFormat();
  const client = useQueryClient();
  const [cart, setCart] = useState<Cart>({});
  const [location, setLocation] = useState("Mesa 1");
  const intent = useRef<OrderIntent | null>(null);
  function updateCart(next: Cart) {
    intent.current = reconcileIntent(intent.current, next, location);
    setCart(next);
  }
  const [filter, setFilter] = useState("all");
  const products = useQuery({
    queryKey: ["products"],
    queryFn: async () => (await api.get<Product[]>("/products")).data,
  });
  const mutation = useMutation({
    mutationFn: async () => {
      intent.current = reconcileIntent(intent.current, cart, location);
      return (
        await api.post<{ id: number; total: number; replayed: boolean }>(
          "/orders",
          {
            location,
            items: cart,
            request_id: intent.current.id,
          },
        )
      ).data;
    },
    onSuccess: (data) => {
      setCart({});
      intent.current = null;
      toast.success(
        t(data.replayed ? "orderRecovered" : "orderSaved", { id: data.id }),
      );
      [
        "orders",
        "movements",
        "inventory",
        "dashboard",
        "baseline",
        "products",
      ].forEach((key) => client.invalidateQueries({ queryKey: [key] }));
    },
  });
  const data = products.data ?? [];
  const count = Object.values(cart).reduce((sum, value) => sum + value, 0);
  const packaging = packagingUnits(cart, data, location);
  return (
    <>
      <PageHead
        eyebrow={t("menuSubtitle")}
        title={t("orders")}
        description={t("ordersIntro")}
      />
      <div className="order-layout">
        <section className="menu-section">
          <div className="menu-tabs" aria-label={t("allProducts")}>
            {[
              { id: "all", label: "allProducts" },
              { id: "Cocina", label: "food" },
              { id: "Barra", label: "drinks" },
            ].map((tab) => (
              <button
                key={tab.id}
                aria-pressed={filter === tab.id}
                className={filter === tab.id ? "active" : ""}
                onClick={() => setFilter(tab.id)}
              >
                {t(tab.label)}
              </button>
            ))}
          </div>
          {products.isPending ? (
            <Loading />
          ) : products.isError ? (
            <ErrorBox error={products.error} retry={() => products.refetch()} />
          ) : (
            <div className="product-grid">
              {data
                .filter(
                  (product) => filter === "all" || product.area === filter,
                )
                .map((product) => (
                  <article className="product-card" key={product.id}>
                    <div
                      className={`product-art art-${product.id}`}
                      aria-hidden="true"
                    >
                      <span>{art[product.id] ?? "🍽️"}</span>
                      <i className="art-leaf" />
                    </div>
                    <div className="product-info">
                      <span className="product-category">
                        {t(product.area === "Cocina" ? "kitchen" : "bar")}
                      </span>
                      <h2>{t(product.id, { defaultValue: product.name })}</h2>
                      <p>{t(`desc-${product.id}`, { defaultValue: "" })}</p>
                      <div className="product-bottom">
                        <strong>{money(product.price)}</strong>
                        <button
                          className="add-product"
                          aria-label={t("addItem", {
                            name: t(product.id, { defaultValue: product.name }),
                          })}
                          disabled={mutation.isPending}
                          onClick={() => {
                            mutation.reset();
                            updateCart(changeQuantity(cart, product.id, 1));
                          }}
                        >
                          {cart[product.id] ? (
                            <>
                              <Check size={15} />
                              <span>{cart[product.id]}</span>
                            </>
                          ) : (
                            <Plus size={20} />
                          )}
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
            </div>
          )}
        </section>
        <aside className="cart-panel panel">
          <div className="cart-head">
            <span>
              <ShoppingBag size={20} />
              {t("cart")}
            </span>
            <span className="count-pill">{count}</span>
          </div>
          <label className="field-label" htmlFor="location">
            {t("location")}
          </label>
          <select
            id="location"
            value={location}
            disabled={mutation.isPending}
            onChange={(event) => {
              mutation.reset();
              intent.current = reconcileIntent(
                intent.current,
                cart,
                event.target.value,
              );
              setLocation(event.target.value);
            }}
          >
            {Array.from({ length: 10 }, (_, index) => (
              <option key={index} value={`Mesa ${index + 1}`}>
                {t("table", { number: index + 1 })}
              </option>
            ))}
            <option value="Para llevar">{t("takeaway")}</option>
          </select>
          {!count ? (
            <Empty title={t("emptyCart")} description={t("emptyCartHint")} />
          ) : (
            <div className="cart-items">
              {data
                .filter((product) => cart[product.id])
                .map((product) => (
                  <div className="cart-item" key={product.id}>
                    <span className="cart-food" aria-hidden="true">
                      {art[product.id]}
                    </span>
                    <div className="cart-item-info">
                      <strong>
                        {t(product.id, { defaultValue: product.name })}
                      </strong>
                      <span>{money(product.price)}</span>
                      <div className="quantity-control">
                        <button
                          disabled={mutation.isPending}
                          aria-label={t("removeItem", {
                            name: t(product.id, { defaultValue: product.name }),
                          })}
                          onClick={() => {
                            mutation.reset();
                            updateCart(changeQuantity(cart, product.id, -1));
                          }}
                        >
                          <Minus size={13} />
                        </button>
                        <span aria-live="polite">{cart[product.id]}</span>
                        <button
                          disabled={
                            mutation.isPending || cart[product.id] >= 100
                          }
                          aria-label={t("addItem", {
                            name: t(product.id, { defaultValue: product.name }),
                          })}
                          onClick={() => {
                            mutation.reset();
                            updateCart(changeQuantity(cart, product.id, 1));
                          }}
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                    </div>
                    <strong className="line-total">
                      {money(product.price * cart[product.id])}
                    </strong>
                  </div>
                ))}
            </div>
          )}
          {packaging > 0 && (
            <p className="packaging-note">
              <UtensilsCrossed size={15} />
              {t("packaging", { count: packaging })}
            </p>
          )}
          <div className="cart-total">
            <span>{t("total")}</span>
            <strong>{money(cartTotal(cart, data))}</strong>
          </div>
          {mutation.isError && (
            <div className="inline-error" role="alert">
              {errorMessage(mutation.error)}
              <small>{t("retrySafety")}</small>
            </div>
          )}
          <button
            className="btn btn-primary cart-submit"
            disabled={
              !count ||
              mutation.isPending ||
              products.isError ||
              products.isPending
            }
            onClick={() => mutation.mutate()}
          >
            {t(mutation.isPending ? "sending" : "sendOrder")}
            <ArrowRight size={17} />
          </button>
          <p className="cart-footnote">{t("stockNote")}</p>
        </aside>
      </div>
      <OrderHistory />
    </>
  );
}
