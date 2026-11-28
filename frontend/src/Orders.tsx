import OrderHistory from "./OrderHistory";
import { reconcileIntent, type OrderIntent } from "./orderIntent";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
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
import { productImage } from "./media";
import type { Product, CashSession, PaymentMethod } from "./types";
import { Empty, ErrorBox, Loading, PageHead, useFormat } from "./ui";

export default function OrdersPage() {
  const { t } = useTranslation();
  const { money } = useFormat();
  const client = useQueryClient();
  const [cart, setCart] = useState<Cart>({});
  const [location, setLocation] = useState("Mesa 1");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [confirmed, setConfirmed] = useState(false);
  const [tab, setTab] = useState<"new" | "history">("new");
  const intent = useRef<OrderIntent | null>(null);
  function updateCart(next: Cart) {
    intent.current = reconcileIntent(
      intent.current,
      next,
      location,
      undefined,
      paymentMethod,
    );
    setConfirmed(false);
    setCart(next);
  }
  const [filter, setFilter] = useState("all");
  const products = useQuery({
    queryKey: ["products"],
    queryFn: async () => (await api.get<Product[]>("/products")).data,
  });
  const cash = useQuery({
    queryKey: ["cash", "current"],
    queryFn: async () =>
      (await api.get<CashSession | null>("/cash/current")).data,
    refetchInterval: 5000,
  });
  const mutation = useMutation({
    mutationFn: async () => {
      intent.current = reconcileIntent(
        intent.current,
        cart,
        location,
        undefined,
        paymentMethod,
      );
      return (
        await api.post<{ id: number; total: number; replayed: boolean }>(
          "/orders",
          {
            location,
            items: cart,
            request_id: intent.current.id,
            payment_method: paymentMethod,
          },
        )
      ).data;
    },
    onSuccess: (data) => {
      setCart({});
      intent.current = null;
      setConfirmed(false);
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
        "cash",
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
      <div className="workspace-tabs" role="tablist" aria-label={t("orders")}>
        <button
          role="tab"
          id="orders-new-tab"
          aria-selected={tab === "new"}
          aria-controls="orders-new-panel"
          onClick={() => setTab("new")}
        >
          {t("newOrderTab")}
        </button>
        <button
          role="tab"
          id="orders-history-tab"
          aria-selected={tab === "history"}
          aria-controls="orders-history-panel"
          onClick={() => setTab("history")}
          disabled={mutation.isPending}
        >
          {t("historyTab")}
        </button>
      </div>
      <div
        role="tabpanel"
        id="orders-new-panel"
        aria-labelledby="orders-new-tab"
        hidden={tab !== "new"}
      >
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
              <ErrorBox
                error={products.error}
                retry={() => products.refetch()}
              />
            ) : (
              <div className="product-grid">
                {data
                  .filter(
                    (product) => filter === "all" || product.area === filter,
                  )
                  .map((product) => (
                    <article
                      className={`product-card ${cart[product.id] ? "in-cart" : ""}`}
                      key={product.id}
                    >
                      <div
                        className={`product-art art-${product.id}`}
                        aria-hidden="true"
                      >
                        <img
                          src={productImage(product.id)}
                          alt=""
                          loading="lazy"
                          className="product-photo"
                        />
                        <span className="product-photo-scrim" />
                        <span className="product-area-pill">
                          {t(product.area === "Cocina" ? "kitchen" : "bar")}
                        </span>
                        {cart[product.id] ? (
                          <span className="product-qty-badge">
                            ×{cart[product.id]}
                          </span>
                        ) : null}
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
                              name: t(product.id, {
                                defaultValue: product.name,
                              }),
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
          <aside className="cart-panel panel" id="order-checkout">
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
                  undefined,
                  paymentMethod,
                );
                setLocation(event.target.value);
                setConfirmed(false);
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
                        <img src={productImage(product.id)} alt="" />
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
                              name: t(product.id, {
                                defaultValue: product.name,
                              }),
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
                              name: t(product.id, {
                                defaultValue: product.name,
                              }),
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
            <label className="field-label" htmlFor="payment-method">
              {t("paymentMethod")}
            </label>
            <select
              id="payment-method"
              value={paymentMethod}
              disabled={mutation.isPending}
              onChange={(e) => {
                const method = e.target.value as PaymentMethod;
                intent.current = reconcileIntent(
                  intent.current,
                  cart,
                  location,
                  undefined,
                  method,
                );
                setPaymentMethod(method);
                setConfirmed(false);
                mutation.reset();
              }}
            >
              <option value="cash">{t("cash")}</option>
              <option value="qr">{t("qr")}</option>
            </select>
            <label className="v2-check" htmlFor="payment-confirm">
              <input
                id="payment-confirm"
                type="checkbox"
                checked={confirmed}
                disabled={mutation.isPending}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              {t("paymentAcknowledgement")}
            </label>
            <p className="v2-note">{t("manualPayment")}</p>
            {cash.isPending ? (
              <Loading />
            ) : cash.isError ? (
              <ErrorBox error={cash.error} retry={() => cash.refetch()} />
            ) : (
              !cash.data && (
                <p className="info-banner">
                  {t("noOpenCash")} <Link to="/cash">{t("openCashLink")}</Link>
                </p>
              )
            )}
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
                !confirmed ||
                cash.isPending ||
                cash.isError ||
                (!cash.data && !mutation.isError) ||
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
        {!!count && (
          <div className="mobile-checkout">
            <strong>
              {money(cartTotal(cart, data))} · {count}
            </strong>
            <button
              className="btn btn-primary"
              onClick={() =>
                document
                  .getElementById("order-checkout")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
            >
              {t("checkout")}
            </button>
          </div>
        )}
      </div>
      <div
        role="tabpanel"
        id="orders-history-panel"
        aria-labelledby="orders-history-tab"
        hidden={tab !== "history"}
      >
        {tab === "history" && <OrderHistory />}
      </div>
    </>
  );
}
