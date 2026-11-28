import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { api, errorMessage } from "./api";
import type { OrderLine } from "./types";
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
                <ul className="history-lines">
                  {lines.map((line) => (
                    <li key={line.id}>
                      <span>
                        {line.quantity}×{" "}
                        {t(line.product_id, { defaultValue: line.name })}
                      </span>
                      {!order.cancelled && <Status status={line.status} />}
                    </li>
                  ))}
                </ul>
                {eligible ? (
                  selected === order.order_id ? (
                    <form onSubmit={submit} className="v2-form">
                      <fieldset
                        disabled={cancel.isPending}
                        className="v2-fields"
                      >
                        <label className="v2-wide">
                          {t("reason")}
                          <input
                            autoFocus
                            required
                            maxLength={500}
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                          />
                        </label>
                        <button
                          className="btn btn-primary"
                          disabled={!reason.trim()}
                        >
                          {t(
                            cancel.isPending ? "saving" : "confirmCancellation",
                          )}
                        </button>
                        <button
                          type="button"
                          className="btn btn-light"
                          onClick={() => {
                            setSelected(null);
                            cancel.reset();
                          }}
                        >
                          {t("cancel")}
                        </button>
                      </fieldset>
                      {cancel.isError && (
                        <p className="inline-error" role="alert">
                          {errorMessage(cancel.error)}
                        </p>
                      )}
                    </form>
                  ) : (
                    <button
                      className="btn btn-light"
                      disabled={cancel.isPending}
                      onClick={() => {
                        setSelected(order.order_id);
                        setReason("");
                        cancel.reset();
                      }}
                    >
                      {t("cancelOrder")}
                    </button>
                  )
                ) : (
                  !order.cancelled && (
                    <p className="v2-note">{t("cannotCancel")}</p>
                  )
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
