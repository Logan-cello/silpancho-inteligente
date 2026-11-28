import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { api, errorMessage } from "./api";
import type { Ingredient, Movement } from "./types";
import { Empty, ErrorBox, Loading, useFormat } from "./ui";

export default function Movements({
  ingredients,
}: {
  ingredients: Ingredient[];
}) {
  const { t } = useTranslation();
  const { number } = useFormat();
  const client = useQueryClient();
  const [ingredient, setIngredient] = useState("");
  const [kind, setKind] = useState<"purchase" | "waste">("purchase");
  const [quantity, setQuantity] = useState("");
  const [cost, setCost] = useState("");
  const [reason, setReason] = useState("");
  const [invalid, setInvalid] = useState(false);
  const selected = ingredients.find((item) => item.id === ingredient);
  const history = useQuery({
    queryKey: ["movements"],
    queryFn: async () => (await api.get<Movement[]>("/movements")).data,
  });
  const mutation = useMutation({
    mutationFn: () =>
      api.post("/movements", {
        ingredient_id: ingredient,
        kind,
        quantity: Number(quantity),
        reason: reason.trim(),
        ...(kind === "purchase" && cost.trim()
          ? { unit_cost: Number(cost) }
          : {}),
      }),
    onSuccess: () => {
      setQuantity("");
      setCost("");
      setReason("");
      setInvalid(false);
      toast.success(t("movementSaved"));
      ["movements", "inventory", "products", "dashboard", "baseline"].forEach(
        (key) => client.invalidateQueries({ queryKey: [key] }),
      );
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    const amount = Number(quantity);
    if (
      !selected ||
      !quantity.trim() ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      (selected.unit === "unid" && !Number.isInteger(amount)) ||
      !reason.trim() ||
      reason.trim().length > 500 ||
      (kind === "purchase" &&
        cost.trim() &&
        (!Number.isFinite(Number(cost)) ||
          Number(cost) < 0 ||
          Number(cost) >= 1000000))
    ) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    mutation.mutate();
  }
  return (
    <section className="panel v2-panel">
      <div className="v2-section-head">
        <h2>{t("movements")}</h2>
        <p>{t("movementIntro")}</p>
      </div>
      <p className="v2-note">{t("movementHelp")}</p>
      <form onSubmit={submit} className="v2-form">
        <fieldset disabled={mutation.isPending} className="v2-fields">
          <label>
            {t("ingredient")}
            <select
              required
              value={ingredient}
              onChange={(e) => setIngredient(e.target.value)}
            >
              <option value="">—</option>
              {ingredients.map((item) => (
                <option key={item.id} value={item.id}>
                  {t(item.id, { defaultValue: item.name })} ({item.unit})
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("movementKind")}
            <select
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as "purchase" | "waste");
                setCost("");
              }}
            >
              <option value="purchase">{t("purchase")}</option>
              <option value="waste">{t("waste")}</option>
            </select>
          </label>
          <label>
            {t("quantity")} {selected && `(${selected.unit})`}
            <input
              required
              type="number"
              min={selected?.unit === "unid" ? "1" : "0"}
              step={selected?.unit === "unid" ? "1" : "any"}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </label>
          {kind === "purchase" && (
            <label>
              {t("optionalCost")}
              <input
                type="number"
                min="0"
                max="999999.999999"
                step="any"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
              />
            </label>
          )}
          <label className="v2-wide">
            {t("reason")}
            <input
              required
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <button className="btn btn-primary" disabled={!ingredients.length}>
            {t(mutation.isPending ? "saving" : "save")}
          </button>
        </fieldset>
        {invalid && (
          <p role="alert" className="inline-error">
            {t("invalidInput")}
          </p>
        )}
        {mutation.isError && (
          <p role="alert" className="inline-error">
            {errorMessage(mutation.error)}
          </p>
        )}
      </form>
      <h3 className="v2-subhead">{t("movementHistory")}</h3>
      {history.isPending ? (
        <Loading />
      ) : history.isError ? (
        <ErrorBox error={history.error} retry={() => history.refetch()} />
      ) : !history.data.length ? (
        <Empty title={t("noMovements")} />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {[
                  "date",
                  "ingredient",
                  "movementKind",
                  "quantity",
                  "reason",
                  "actor",
                ].map((key) => (
                  <th key={key}>{t(key)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {history.data.map((movement) => (
                <tr key={movement.id}>
                  <td>{movement.created_at.replace("T", " ").slice(0, 19)}</td>
                  <td>
                    {t(movement.ingredient_id, { defaultValue: movement.name })}
                  </td>
                  <td>
                    {t(movement.kind)}
                    {movement.order_id != null && ` #${movement.order_id}`}
                  </td>
                  <td className={movement.quantity < 0 ? "low-value" : ""}>
                    {movement.quantity > 0 ? "+" : ""}
                    {number(movement.quantity, 6)}
                  </td>
                  <td>{movement.reason}</td>
                  <td>{movement.actor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
