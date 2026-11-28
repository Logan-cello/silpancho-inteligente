import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ClipboardList, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "./api";
import ActionDrawer from "./ActionDrawer";
import { validRequestQuantity } from "./cashAmounts";
import type { RequestIngredient, ReplenishmentRequest, Role } from "./types";
import { Empty, ErrorBox, Loading, PageHead } from "./ui";

export default function ReplenishmentPage({ role }: { role: Role }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [ingredientId, setIngredientId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [station, setStation] = useState<"kitchen" | "bar">("kitchen");
  const [priority, setPriority] = useState<"normal" | "urgent">("normal");
  const [reason, setReason] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [status, setStatus] = useState<
    "in_progress" | "fulfilled" | "rejected"
  >("in_progress");
  const [resolutionReason, setResolutionReason] = useState("");
  const [validation, setValidation] = useState("");
  const ingredients = useQuery({
    queryKey: ["replenishment", "ingredients"],
    queryFn: async () =>
      (await api.get<RequestIngredient[]>("/replenishment/ingredients")).data,
  });
  const requests = useQuery({
    queryKey: ["replenishment", "requests"],
    queryFn: async () =>
      (await api.get<ReplenishmentRequest[]>("/replenishment/requests")).data,
    refetchInterval: 5000,
  });
  const refresh = () =>
    client.invalidateQueries({ queryKey: ["replenishment"] });
  const create = useMutation({
    mutationFn: () =>
      api.post("/replenishment/requests", {
        ingredient_id: ingredientId,
        quantity: Number(quantity.replace(",", ".")),
        ...(role === "admin" ? { station } : {}),
        priority,
        reason: reason.trim(),
      }),
    onSuccess: () => {
      toast.success(t("requestSaved"));
      setCreateOpen(false);
      setQuantity("");
      setReason("");
      setIngredientId("");
      refresh();
    },
    onError: () => {
      refresh();
    },
  });
  const resolve = useMutation({
    mutationFn: () =>
      api.post(`/replenishment/requests/${selected}/resolve`, {
        status,
        reason: resolutionReason.trim(),
      }),
    onSuccess: () => {
      toast.success(t("resolutionSaved"));
      setSelected(null);
      setResolutionReason("");
      refresh();
    },
    onError: () => {
      refresh();
    },
  });
  const ingredient = ingredients.data?.find((item) => item.id === ingredientId);
  const validReason = (value: string) =>
    value.trim().length > 0 && value.trim().length <= 500;
  const validQuantity =
    !!ingredient && validRequestQuantity(quantity, ingredient.unit);
  const busy = create.isPending || resolve.isPending;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!validQuantity) {
      setValidation(t("invalidRequestQuantity"));
      return;
    }
    if (!validReason(reason)) return;
    setValidation("");
    create.mutate();
  }
  const statusKey = (value: ReplenishmentRequest["status"]) =>
    value === "pending"
      ? "requestPending"
      : value === "in_progress"
        ? "requestInProgress"
        : value;
  return (
    <>
      <PageHead
        eyebrow={t("replenishmentTracking")}
        title={t("replenishment")}
        description={t("replenishmentIntro")}
      >
        <button
          id="request-create-action"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => setCreateOpen(true)}
        >
          {t("newRequest")}
        </button>
        <button
          className="btn btn-light"
          disabled={busy}
          onClick={() => refresh()}
        >
          <RefreshCw size={16} />
          {t("retry")}
        </button>
      </PageHead>
      <div className="info-banner">
        <ClipboardList size={20} />
        <p>{t("requestNoStock")}</p>
      </div>
      <ActionDrawer
        open={createOpen}
        title={t("newRequest")}
        onClose={() => setCreateOpen(false)}
        pending={busy}
      >
        <p className="v2-note">{t("requestPolling")}</p>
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
              <label htmlFor="request-ingredient">
                {t("ingredient")}
                <select
                  id="request-ingredient"
                  required
                  value={ingredientId}
                  onChange={(e) => {
                    setIngredientId(e.target.value);
                    setValidation("");
                  }}
                >
                  <option value="">{t("selectIngredient")}</option>
                  {ingredients.data.map((item) => (
                    <option value={item.id} key={item.id}>
                      {t(item.id, { defaultValue: item.name })} · {item.unit}
                    </option>
                  ))}
                </select>
              </label>
              <label htmlFor="request-quantity">
                {t("quantityRequested")}
                {ingredient ? ` (${ingredient.unit})` : ""}
                <input
                  id="request-quantity"
                  inputMode="decimal"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  aria-describedby="request-quantity-hint"
                />
                <small id="request-quantity-hint">
                  {t("invalidRequestQuantity")}
                </small>
              </label>
              {role === "admin" && (
                <label htmlFor="request-station">
                  {t("station")}
                  <select
                    id="request-station"
                    value={station}
                    onChange={(e) =>
                      setStation(e.target.value as "kitchen" | "bar")
                    }
                  >
                    <option value="kitchen">{t("kitchen")}</option>
                    <option value="bar">{t("bar")}</option>
                  </select>
                </label>
              )}
              <label htmlFor="request-priority">
                {t("priority")}
                <select
                  id="request-priority"
                  value={priority}
                  onChange={(e) =>
                    setPriority(e.target.value as "normal" | "urgent")
                  }
                >
                  <option value="normal">{t("normal")}</option>
                  <option value="urgent">{t("urgent")}</option>
                </select>
              </label>
              <label htmlFor="request-reason" className="v2-wide">
                {t("reason")}
                <textarea
                  id="request-reason"
                  required
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <button
                className="btn btn-primary"
                disabled={!validQuantity || !validReason(reason)}
              >
                {t(create.isPending ? "saving" : "submitRequest")}
              </button>
            </fieldset>
          </form>
        )}
        {validation && (
          <p className="inline-error" role="alert">
            {validation}
          </p>
        )}
        {create.isError && (
          <p className="inline-error" role="alert">
            {errorMessage(create.error, "replenishment")}
          </p>
        )}
      </ActionDrawer>
      <section className="panel v2-panel">
        <div className="v2-section-head">
          <h2>{t("requestQueue")}</h2>
        </div>
        {requests.isPending ? (
          <Loading />
        ) : requests.isError ? (
          <ErrorBox error={requests.error} retry={() => requests.refetch()} />
        ) : !requests.data.length ? (
          <Empty title={t("noRequests")} />
        ) : (
          <div className="request-list">
            {requests.data.map((request) => (
              <article
                className={`history-order request-card ${request.priority === "urgent" && !["fulfilled", "rejected"].includes(request.status) ? "is-urgent" : ""}`}
                key={request.id}
              >
                <div className="v2-row">
                  <h3>
                    #{request.id} ·{" "}
                    {t(request.ingredient_id, { defaultValue: request.name })}
                  </h3>
                  <div className="request-badges">
                    <span
                      className={`badge ${request.status === "fulfilled" ? "ready" : request.status === "rejected" ? "cancelled" : "pending"}`}
                    >
                      {t(statusKey(request.status))}
                    </span>
                    <span
                      className={`badge ${request.priority === "urgent" ? "urgent" : "cancelled"}`}
                    >
                      {t(request.priority)}
                    </span>
                  </div>
                </div>
                <p className="request-quantity">
                  {request.quantity} {request.unit}{" "}
                  <span>· {t(request.station)}</span>
                </p>
                <p className="request-reason">{request.reason}</p>
                <p className="v2-note">
                  {t("createdBy")}: {request.actor} ·{" "}
                  {request.created_at.replace("T", " ").slice(0, 19)}
                  <br />
                  {t("updatedAt")}:{" "}
                  {request.updated_at.replace("T", " ").slice(0, 19)}
                </p>
                {request.resolution_reason && (
                  <div className="saved-review">
                    <strong>
                      {t("resolution")} · {request.resolved_by}
                    </strong>
                    <p>{request.resolution_reason}</p>
                  </div>
                )}
                {role === "admin" &&
                  ["pending", "in_progress"].includes(request.status) && (
                    <>
                      <button
                        className="btn btn-light"
                        disabled={busy}
                        onClick={() => {
                          setSelected(request.id);
                          setStatus(
                            request.status === "pending"
                              ? "in_progress"
                              : "fulfilled",
                          );
                          setResolutionReason("");
                          resolve.reset();
                        }}
                      >
                        {t("manageRequest")}
                      </button>
                      <ActionDrawer
                        open={selected === request.id}
                        title={t("manageRequest")}
                        onClose={() => setSelected(null)}
                        pending={busy}
                      >
                        <form
                          className="v2-form"
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (validReason(resolutionReason)) resolve.mutate();
                          }}
                        >
                          <fieldset className="v2-fields" disabled={busy}>
                            <label htmlFor={`resolution-status-${request.id}`}>
                              {t("resolution")}
                              <select
                                id={`resolution-status-${request.id}`}
                                value={status}
                                onChange={(e) =>
                                  setStatus(e.target.value as typeof status)
                                }
                              >
                                {request.status === "pending" && (
                                  <option value="in_progress">
                                    {t("requestInProgress")}
                                  </option>
                                )}
                                <option value="fulfilled">
                                  {t("fulfilled")}
                                </option>
                                <option value="rejected">
                                  {t("rejected")}
                                </option>
                              </select>
                            </label>
                            <label htmlFor={`resolution-reason-${request.id}`}>
                              {t("resolutionReason")}
                              <input
                                id={`resolution-reason-${request.id}`}
                                required
                                maxLength={500}
                                value={resolutionReason}
                                onChange={(e) =>
                                  setResolutionReason(e.target.value)
                                }
                              />
                            </label>
                            <p className="v2-note v2-wide">
                              {t("requestNoStock")}
                            </p>
                            <button
                              className="btn btn-primary"
                              disabled={!validReason(resolutionReason)}
                            >
                              {t(
                                resolve.isPending ? "saving" : "saveResolution",
                              )}
                            </button>
                            <button
                              className="btn btn-light"
                              type="button"
                              onClick={() => {
                                setSelected(null);
                                resolve.reset();
                              }}
                            >
                              {t("cancel")}
                            </button>
                          </fieldset>
                          {resolve.isError && (
                            <p className="inline-error" role="alert">
                              {errorMessage(resolve.error, "replenishment")}
                            </p>
                          )}
                        </form>
                      </ActionDrawer>
                    </>
                  )}
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
