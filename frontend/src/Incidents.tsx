import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { api, errorMessage } from "./api";
import ActionDrawer from "./ActionDrawer";
import { validRequestQuantity } from "./cashAmounts";
import type { Incident, OrderLine, RequestIngredient, Role } from "./types";
import { Empty, ErrorBox, Loading, PageHead } from "./ui";

export default function IncidentsPage({ role }: { role: Role }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [ingredientId, setIngredientId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [kind, setKind] = useState<"waste" | "damage">("waste");
  const [station, setStation] = useState<"kitchen" | "bar">(
    role === "bar" ? "bar" : "kitchen",
  );
  const [priority, setPriority] = useState<"normal" | "urgent">("normal");
  const [reason, setReason] = useState("");
  const [orderLine, setOrderLine] = useState("");
  const [selected, setSelected] = useState<Incident | null>(null);
  const [decision, setDecision] = useState<"approved" | "rejected">("rejected");
  const [effect, setEffect] = useState<"" | "none" | "deduct_unreserved">("");
  const [resolution, setResolution] = useState("");
  const ingredients = useQuery({
    queryKey: ["replenishment", "ingredients"],
    queryFn: async () =>
      (await api.get<RequestIngredient[]>("/replenishment/ingredients")).data,
  });
  const incidents = useQuery({
    queryKey: ["incidents"],
    queryFn: async () => (await api.get<Incident[]>("/incidents")).data,
    refetchInterval: 5000,
  });
  const orders = useQuery({
    queryKey: ["orders"],
    queryFn: async () => (await api.get<OrderLine[]>("/orders")).data,
    refetchInterval: 5000,
  });
  const refresh = () => {
    client.invalidateQueries({ queryKey: ["incidents"] });
    client.invalidateQueries({ queryKey: ["operations"] });
  };
  const create = useMutation({
    mutationFn: () =>
      api.post("/incidents", {
        ingredient_id: ingredientId,
        quantity: Number(quantity.replace(",", ".")),
        kind,
        priority,
        reason: reason.trim(),
        ...(role === "admin" ? { station } : {}),
        order_line_id: orderLine ? Number(orderLine) : null,
      }),
    onSuccess: () => {
      toast.success(t("incidentSaved"));
      setCreateOpen(false);
      setIngredientId("");
      setQuantity("");
      setReason("");
      setOrderLine("");
      refresh();
    },
    onError: refresh,
  });
  const resolve = useMutation({
    mutationFn: () =>
      api.post(`/incidents/${selected?.id}/resolve`, {
        decision,
        reason: resolution.trim(),
        stock_effect:
          decision === "rejected" || selected?.order_line_id ? "none" : effect,
      }),
    onSuccess: () => {
      toast.success(t("incidentResolved"));
      setSelected(null);
      refresh();
      for (const key of ["inventory", "movements", "baseline", "dashboard"])
        client.invalidateQueries({ queryKey: [key] });
    },
    onError: refresh,
  });
  const ingredient = ingredients.data?.find((item) => item.id === ingredientId);
  const validReason = (text: string) =>
    !!text.trim() && text.trim().length <= 500;
  const valid =
    !!ingredient &&
    validRequestQuantity(quantity, ingredient.unit) &&
    validReason(reason);
  const busy = create.isPending || resolve.isPending;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (valid) create.mutate();
  }
  return (
    <>
      <PageHead title={t("incidents")} description={t("incidentsIntro")}>
        <button
          id="incident-create-action"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => setCreateOpen(true)}
        >
          {t("newIncident")}
        </button>
      </PageHead>
      <div className="info-banner">{t("incidentStockWarning")}</div>
      <section className="panel v2-panel">
        <div className="v2-section-head">
          <h2>{t("reviewQueue")}</h2>
          <p>{t("requestPolling")}</p>
        </div>
        {incidents.isPending ? (
          <Loading />
        ) : incidents.isError ? (
          <ErrorBox error={incidents.error} retry={() => incidents.refetch()} />
        ) : !incidents.data.length ? (
          <Empty title={t("noIncidents")} />
        ) : (
          <div className="request-list">
            {incidents.data.map((incident) => (
              <article
                className={`history-order request-card ${incident.priority === "urgent" && incident.status === "pending" ? "is-urgent" : ""}`}
                key={incident.id}
              >
                <div className="v2-row">
                  <h3>
                    #{incident.id} ·{" "}
                    {t(incident.ingredient_id, { defaultValue: incident.name })}
                  </h3>
                  <div className="request-badges">
                    <span
                      className={`badge ${incident.status === "approved" ? "ready" : incident.status === "rejected" ? "cancelled" : "pending"}`}
                    >
                      {t(
                        incident.status === "pending"
                          ? "incidentPending"
                          : incident.status,
                      )}
                    </span>
                    <span className="badge cancelled">
                      {t(incident.priority)}
                    </span>
                  </div>
                </div>
                <p className="request-quantity">
                  {incident.quantity} {incident.unit}{" "}
                  <span>
                    · {t(incident.kind)} · {t(incident.station)}
                  </span>
                </p>
                <p className="request-reason">{incident.reason}</p>
                <p className="v2-note">
                  {t("createdBy")}: {incident.actor} ·{" "}
                  {incident.created_at.replace("T", " ").slice(0, 19)}
                  {incident.order_line_id && (
                    <>
                      {" "}
                      · {t("order")} #{incident.order_line_id}
                    </>
                  )}
                </p>
                {incident.resolution_reason && (
                  <div className="saved-review">
                    <strong>
                      {t("resolution")} · {incident.resolved_by}
                    </strong>
                    <p>{incident.resolution_reason}</p>
                    <p>
                      {t("stockEffectRecorded")}:{" "}
                      {t(
                        incident.stock_effect === "deduct_unreserved"
                          ? "deductUnreserved"
                          : "noStockEffect",
                      )}
                    </p>
                  </div>
                )}
                {role === "admin" && incident.status === "pending" && (
                  <button
                    className="btn btn-light"
                    disabled={busy}
                    onClick={() => {
                      setSelected(incident);
                      setDecision("rejected");
                      setEffect("");
                      setResolution("");
                      resolve.reset();
                    }}
                  >
                    {t("reviewIncident")}
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
      <ActionDrawer
        open={createOpen}
        title={t("newIncident")}
        onClose={() => setCreateOpen(false)}
        pending={busy}
      >
        {ingredients.isPending ? (
          <Loading />
        ) : ingredients.isError ? (
          <ErrorBox
            error={ingredients.error}
            retry={() => ingredients.refetch()}
          />
        ) : (
          <form className="v2-form" onSubmit={submit}>
            <fieldset className="v2-fields" disabled={busy}>
              <label htmlFor="incident-ingredient">
                {t("ingredient")}
                <select
                  id="incident-ingredient"
                  required
                  value={ingredientId}
                  onChange={(e) => setIngredientId(e.target.value)}
                >
                  <option value="">{t("selectIngredient")}</option>
                  {ingredients.data.map((item) => (
                    <option value={item.id} key={item.id}>
                      {t(item.id, { defaultValue: item.name })} · {item.unit}
                    </option>
                  ))}
                </select>
              </label>
              <label htmlFor="incident-quantity">
                {t("quantityRequested")}
                <input
                  id="incident-quantity"
                  inputMode="decimal"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
                <small>{t("invalidRequestQuantity")}</small>
              </label>
              <label htmlFor="incident-kind">
                {t("incidentKind")}
                <select
                  id="incident-kind"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as typeof kind)}
                >
                  <option value="waste">{t("waste")}</option>
                  <option value="damage">{t("damage")}</option>
                </select>
              </label>
              {role === "admin" && (
                <label htmlFor="incident-station">
                  {t("station")}
                  <select
                    id="incident-station"
                    value={station}
                    onChange={(e) => {
                      setStation(e.target.value as typeof station);
                      setOrderLine("");
                    }}
                  >
                    <option value="kitchen">{t("kitchen")}</option>
                    <option value="bar">{t("bar")}</option>
                  </select>
                </label>
              )}
              <label htmlFor="incident-priority">
                {t("priority")}
                <select
                  id="incident-priority"
                  value={priority}
                  onChange={(e) =>
                    setPriority(e.target.value as typeof priority)
                  }
                >
                  <option value="normal">{t("normal")}</option>
                  <option value="urgent">{t("urgent")}</option>
                </select>
              </label>
              <label className="v2-wide" htmlFor="incident-line">
                {t("orderLineOptional")}
                <select
                  id="incident-line"
                  value={orderLine}
                  disabled={orders.isPending || orders.isError}
                  onChange={(e) => setOrderLine(e.target.value)}
                >
                  <option value="">{t("noRelatedOrder")}</option>
                  {orders.data
                    ?.filter(
                      (line) =>
                        !line.cancelled &&
                        line.area ===
                          (station === "kitchen" ? "Cocina" : "Barra"),
                    )
                    .map((line) => (
                      <option key={line.id} value={line.id}>
                        #{line.order_id} · {line.quantity}×{" "}
                        {t(line.product_id, { defaultValue: line.name })}
                      </option>
                    ))}
                </select>
              </label>
              {orders.isError && (
                <div className="v2-wide">
                  <ErrorBox
                    error={orders.error}
                    retry={() => orders.refetch()}
                  />
                </div>
              )}
              <label className="v2-wide" htmlFor="incident-reason">
                {t("reason")}
                <textarea
                  id="incident-reason"
                  required
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              {orderLine && (
                <p className="v2-note v2-wide">{t("orderLinkedWarning")}</p>
              )}
              <button className="btn btn-primary" disabled={!valid}>
                {t(create.isPending ? "saving" : "newIncident")}
              </button>
            </fieldset>
          </form>
        )}
        {create.isError && (
          <p className="inline-error" role="alert">
            {errorMessage(create.error, "replenishment")}
          </p>
        )}
      </ActionDrawer>
      <ActionDrawer
        open={selected !== null}
        title={t("reviewIncident")}
        onClose={() => setSelected(null)}
        pending={busy}
      >
        <p className="info-banner">
          {t(
            selected?.order_line_id
              ? "orderLinkedWarning"
              : "incidentStockWarning",
          )}
        </p>
        <form
          className="v2-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (
              validReason(resolution) &&
              (decision === "rejected" || selected?.order_line_id || effect)
            )
              resolve.mutate();
          }}
        >
          <fieldset className="v2-fields" disabled={busy}>
            <label htmlFor="incident-decision">
              {t("decision")}
              <select
                id="incident-decision"
                value={decision}
                onChange={(e) => setDecision(e.target.value as typeof decision)}
              >
                <option value="rejected">{t("rejected")}</option>
                <option value="approved">{t("approved")}</option>
              </select>
            </label>
            {decision === "approved" && !selected?.order_line_id && (
              <label htmlFor="incident-stock-effect">
                {t("stockEffect")}
                <select
                  id="incident-stock-effect"
                  value={effect}
                  required
                  onChange={(e) => setEffect(e.target.value as typeof effect)}
                >
                  <option value="">{t("chooseEffect")}</option>
                  <option value="none">{t("noStockEffect")}</option>
                  <option value="deduct_unreserved">
                    {t("deductUnreserved")}
                  </option>
                </select>
              </label>
            )}
            <label className="v2-wide" htmlFor="incident-resolution">
              {t("resolutionReason")}
              <textarea
                id="incident-resolution"
                required
                maxLength={500}
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
              />
            </label>
            <button
              className="btn btn-primary"
              disabled={
                !validReason(resolution) ||
                (decision === "approved" && !selected?.order_line_id && !effect)
              }
            >
              {t(resolve.isPending ? "saving" : "saveResolution")}
            </button>
          </fieldset>
        </form>
        {resolve.isError && (
          <p className="inline-error" role="alert">
            {errorMessage(resolve.error, "replenishment")}
          </p>
        )}
      </ActionDrawer>
    </>
  );
}
