import Movements from "./Movements";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { AlertCircle, Check, Pencil, Search, X } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "./api";
import type { Ingredient } from "./types";
import { Empty, ErrorBox, Loading, PageHead, useFormat } from "./ui";

export default function InventoryPage() {
  const { t } = useTranslation();
  const { number } = useFormat();
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [cost, setCost] = useState("");
  const [invalid, setInvalid] = useState(false);
  const query = useQuery({
    queryKey: ["inventory"],
    queryFn: async () => (await api.get<Ingredient[]>("/inventory")).data,
  });
  const mutation = useMutation({
    mutationFn: async () =>
      api.patch(`/inventory/${editing}/cost`, { cost: Number(cost) }),
    onSuccess: () => {
      setEditing(null);
      toast.success(t("costSaved"));
      ["inventory", "products", "baseline", "dashboard"].forEach((key) =>
        client.invalidateQueries({ queryKey: [key] }),
      );
    },
  });
  function save(event: FormEvent) {
    event.preventDefault();
    if (
      !cost.trim() ||
      !Number.isFinite(Number(cost)) ||
      Number(cost) < 0 ||
      Number(cost) >= 1000000
    ) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    mutation.mutate();
  }
  const data =
    query.data?.filter((item) =>
      `${t(item.id, { defaultValue: item.name })} ${item.name} ${item.id}`
        .toLowerCase()
        .includes(search.toLowerCase()),
    ) ?? [];
  return (
    <>
      <PageHead
        eyebrow={t("administration")}
        title={t("inventory")}
        description={t("inventoryIntro")}
      />
      <div className="info-banner">
        <AlertCircle size={19} />
        <p>{t("costUnitHelp")}</p>
      </div>
      <section className="panel inventory-panel">
        <div className="inventory-toolbar">
          <label className="search-field">
            <Search size={18} />
            <input
              aria-label={t("search")}
              placeholder={t("searchInventory")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <span>
            {query.data?.length ?? "—"} {t("ingredients")}
          </span>
        </div>
        {query.isPending ? (
          <Loading />
        ) : query.isError ? (
          <ErrorBox error={query.error} retry={() => query.refetch()} />
        ) : !data.length ? (
          <Empty title={t("noResults")} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t("product")}</th>
                  <th>{t("stock")}</th>
                  <th>{t("minimum")}</th>
                  <th>{t("status")}</th>
                  <th>{t("unitCost")}</th>
                </tr>
              </thead>
              <tbody>
                {data.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{t(item.id, { defaultValue: item.name })}</strong>
                      <small>{item.id}</small>
                    </td>
                    <td>
                      <strong className={item.low ? "low-value" : ""}>
                        {number(item.stock, 2)}{" "}
                        <span className="unit">{item.unit}</span>
                      </strong>
                    </td>
                    <td>
                      {number(item.minimum)} {item.unit}
                    </td>
                    <td>
                      <span
                        className={`badge ${item.low ? "pending" : "ready"}`}
                      >
                        <i />
                        {t(item.low ? "stockLow" : "stockHealthy")}
                      </span>
                    </td>
                    <td>
                      {editing === item.id ? (
                        <form className="cost-edit" onSubmit={save}>
                          <input
                            aria-label={`${t("unitCost")} ${t(item.id, { defaultValue: item.name })}`}
                            type="number"
                            min="0"
                            max="999999.999999"
                            step="any"
                            value={cost}
                            disabled={mutation.isPending}
                            onChange={(e) => {
                              setCost(e.target.value);
                              setInvalid(false);
                              mutation.reset();
                            }}
                            autoFocus
                            required
                          />
                          <button
                            className="icon-button save-cost"
                            type="submit"
                            disabled={mutation.isPending}
                            title={t("save")}
                            aria-label={t("save")}
                          >
                            <Check size={16} />
                          </button>
                          <button
                            className="icon-button"
                            type="button"
                            disabled={mutation.isPending}
                            onClick={() => {
                              setEditing(null);
                              mutation.reset();
                            }}
                            title={t("cancel")}
                            aria-label={t("cancel")}
                          >
                            <X size={16} />
                          </button>
                          {invalid && (
                            <span className="inline-error" role="alert">
                              {t("invalidCost")}
                            </span>
                          )}
                          {mutation.isError && (
                            <span className="inline-error" role="alert">
                              {errorMessage(mutation.error)}
                            </span>
                          )}
                        </form>
                      ) : (
                        <button
                          className="cost-button"
                          disabled={mutation.isPending}
                          onClick={() => {
                            setEditing(item.id);
                            setCost(String(item.cost));
                            setInvalid(false);
                            mutation.reset();
                          }}
                          aria-label={`${t("editCost")}: ${t(item.id, { defaultValue: item.name })}`}
                        >
                          <span>
                            Bs {number(item.cost, 6)} / {item.unit}
                          </span>
                          <Pencil size={13} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="table-footnote">{t("stockNote")}</p>
      </section>
      <Movements ingredients={query.data ?? []} />
    </>
  );
}
