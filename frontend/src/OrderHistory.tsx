import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { api, errorMessage, readSession } from "./api";
import { Link } from "react-router-dom";
import ActionDrawer from "./ActionDrawer";
import { productImage } from "./media";
import type { OrderLine, CashSession } from "./types";
import {
  Empty,
  ErrorBox,
  Loading,
  Status,
  translatedLocation,
  useFormat,
} from "./ui";

export default function OrderHistory() {
  const { t } = useTranslation();
  const { money } = useFormat();
  const client = useQueryClient();
  const [selected, setSelected] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [refundSelected, setRefundSelected] = useState<number | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const admin = readSession()?.user.role === "admin";
  const cash = useQuery({
    queryKey: ["cash", "current"],
    queryFn: async () =>
      (await api.get<CashSession | null>("/cash/current")).data,
    refetchInterval: 5000,
  });
  const orders = useQuery({
    queryKey: ["orders"],
    queryFn: async () => (await api.get<OrderLine[]>("/orders")).data,
    refetchInterval: 3000,
  });
  const cancel = useMutation({
    mutationFn: () =>
      api.post(`/orders/${selected}/cancel`, { reason: reason.trim() }),
    onSuccess: () => {
      setSelected(null);
      setReason("");
      toast.success(t("orderCancelled"));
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
  const refund = useMutation({
    mutationFn: () =>
      api.post(`/orders/${refundSelected}/refund`, {
        reason: refundReason.trim(),
      }),
    onSuccess: () => {
      setRefundSelected(null);
      setRefundReason("");
      toast.success(t("refundConfirmed"));
      client.invalidateQueries({ queryKey: ["orders"] });
      client.invalidateQueries({ queryKey: ["cash"] });
    },
    onError: () => {
      client.invalidateQueries({ queryKey: ["orders"] });
      client.invalidateQueries({ queryKey: ["cash"] });
    },
  });
  const groups = Object.values(
    (orders.data ?? []).reduce<Record<number, OrderLine[]>>((result, line) => {
      (result[line.order_id] ??= []).push(line);
      return result;
    }, {}),
  ).sort((a, b) => b[0].order_id - a[0].order_id);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (reason.trim() && reason.trim().length <= 500) cancel.mutate();
  }
  return (
    <section className="panel v2-panel">
      <div className="v2-section-head">
        <h2>{t("orderHistory")}</h2>
        <p>{t("cancellationHelp")}</p>
        <p>{t("cancellationNotRefund")}</p>
      </div>
      {orders.isPending ? (
        <Loading />
      ) : orders.isError ? (
        <ErrorBox error={orders.error} retry={() => orders.refetch()} />
      ) : !groups.length ? (
        <Empty title={t("noOrders")} />
      ) : (
        <div className="order-history">
          {groups.map((lines) => {
            const order = lines[0];
            const eligible = lines.every(
              (line) => line.cancellable && !line.cancelled,
            );
            return (
              <article
                className={`history-order ${order.cancelled ? "is-cancelled" : ""}`}
                key={order.order_id}
              >
                <div className="v2-row">
                  <h3>
                    {t("order")} #{order.order_id} ·{" "}
                    {translatedLocation(order.location, t)}
                  </h3>
                  <strong>
                    {money(
                      lines.reduce(
                        (total, line) => total + line.quantity * line.price,
                        0,
                      ),
                    )}
                  </strong>
                </div>
                <p className="v2-note">
                  {order.created_at.replace("T", " ").slice(0, 19)}
                </p>
                {order.cancelled && (
                  <p className="badge cancelled">{t("cancelled")}</p>
                )}
                <div className="payment-record">
                  <span
                    className={`badge ${order.payment_status === "paid" ? "ready" : "cancelled"}`}
                  >
                    {t(
                      order.payment_status === "paid"
                        ? "paymentPaid"
                        : order.payment_status === "refunded"
                          ? "paymentRefunded"
                          : "paymentUnrecorded",
                    )}
                  </span>
                  {order.payment_method && (
                    <strong>
                      {t(order.payment_method)} ·{" "}
                      {money((order.paid_centavos ?? 0) / 100)}
                    </strong>
                  )}
                </div>
                <ul className="history-lines">
                  {lines.map((line) => (
                    <li key={line.id}>
                      <span className="history-line-item">
                        <img
                          src={productImage(line.product_id)}
                          alt=""
                          aria-hidden="true"
                          className="table-thumb"
                        />
                        <span>
                          {line.quantity}×{" "}
                          {t(line.product_id, { defaultValue: line.name })}
                        </span>
                      </span>
                      {!order.cancelled && <Status status={line.status} />}
                    </li>
                  ))}
                </ul>
                <div className="action-toolbar">
                  {eligible ? (
                    <button
                      className="btn btn-light"
                      disabled={cancel.isPending || refund.isPending}
                      onClick={() => {
                        if (selected !== order.order_id) setReason("");
                        setSelected(order.order_id);
                      }}
                    >
                      {t("cancelOrder")}
                    </button>
                  ) : (
                    !order.cancelled && (
                      <p className="v2-note">{t("cannotCancel")}</p>
                    )
                  )}
                  {admin && order.payment_status === "paid" && (
                    <button
                      className="btn btn-light"
                      disabled={
                        refund.isPending ||
                        cancel.isPending ||
                        !cash.data ||
                        cash.isError
                      }
                      onClick={() => {
                        if (refundSelected !== order.order_id)
                          setRefundReason("");
                        setRefundSelected(order.order_id);
                      }}
                    >
                      {t("refundOrder")}
                    </button>
                  )}
                </div>
                <ActionDrawer
                  open={selected === order.order_id}
                  title={t("cancelOrder")}
                  onClose={() => setSelected(null)}
                  pending={cancel.isPending}
                >
                  <p className="info-banner">{t("cancellationNotRefund")}</p>
                  <form onSubmit={submit} className="v2-form">
                    <fieldset disabled={cancel.isPending} className="v2-fields">
                      <label
                        className="v2-wide"
                        htmlFor={`cancel-reason-${order.order_id}`}
                      >
                        {t("reason")}
                        <input
                          id={`cancel-reason-${order.order_id}`}
                          required
                          maxLength={500}
                          value={reason}
                          onChange={(event) => setReason(event.target.value)}
                        />
                      </label>
                      <button
                        className="btn btn-primary"
                        disabled={!reason.trim()}
                      >
                        {t(cancel.isPending ? "saving" : "confirmCancellation")}
                      </button>
                    </fieldset>
                    {cancel.isError && (
                      <p className="inline-error" role="alert">
                        {errorMessage(cancel.error)}
                      </p>
                    )}
                  </form>
                </ActionDrawer>
                {admin && order.payment_status === "paid" && (
                  <>
                    <ActionDrawer
                      open={refundSelected === order.order_id}
                      title={t("refundOrder")}
                      onClose={() => setRefundSelected(null)}
                      pending={refund.isPending}
                    >
                      <p className="info-banner">{t("refundWarning")}</p>
                      <form
                        className="v2-form"
                        onSubmit={(event) => {
                          event.preventDefault();
                          if (
                            refundReason.trim() &&
                            refundReason.trim().length <= 500 &&
                            cash.data
                          )
                            refund.mutate();
                        }}
                      >
                        <fieldset
                          className="v2-fields"
                          disabled={
                            refund.isPending || !cash.data || cash.isError
                          }
                        >
                          <label
                            className="v2-wide"
                            htmlFor={`refund-reason-${order.order_id}`}
                          >
                            {t("reason")}
                            <input
                              id={`refund-reason-${order.order_id}`}
                              required
                              maxLength={500}
                              value={refundReason}
                              onChange={(event) =>
                                setRefundReason(event.target.value)
                              }
                            />
                          </label>
                          <button
                            className="btn btn-primary"
                            disabled={!refundReason.trim()}
                          >
                            {t(refund.isPending ? "saving" : "confirmRefund")}
                          </button>
                        </fieldset>
                        {refund.isError && (
                          <p className="inline-error" role="alert">
                            {errorMessage(refund.error, "cash")}
                          </p>
                        )}
                      </form>
                    </ActionDrawer>
                    {!cash.isPending && !cash.isError && !cash.data && (
                      <p className="v2-note">
                        {t("refundRequiresCash")}{" "}
                        <Link to="/cash">{t("openCashLink")}</Link>
                      </p>
                    )}
                    {cash.isError && (
                      <ErrorBox
                        error={cash.error}
                        retry={() => cash.refetch()}
                      />
                    )}
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
