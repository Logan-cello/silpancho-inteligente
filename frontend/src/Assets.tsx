import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { api, errorMessage } from "./api";
import ActionDrawer from "./ActionDrawer";
import {
  parseWholeQuantity,
  reconcileCashIntent,
  type CashIntent,
} from "./cashAmounts";
import type { Asset, AssetMovement, Maintenance } from "./types";
import { Empty, ErrorBox, Loading, PageHead } from "./ui";

type Drawer = "create" | "movement" | "maintenance" | "audit";
type MutationAction = {
  action: Exclude<Drawer, "audit">;
  path: string;
  body: Record<string, unknown>;
};

export default function AssetsPage() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [tab, setTab] = useState<"assets" | "maintenance">("assets");
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<Asset["category"]>("utensil");
  const [unit, setUnit] = useState("");
  const [kind, setKind] = useState<AssetMovement["kind"]>("receive");
  const [quantity, setQuantity] = useState("");
  const [holder, setHolder] = useState("");
  const [reason, setReason] = useState("");
  const [maintenanceStatus, setMaintenanceStatus] =
    useState<Maintenance["status"]>("scheduled");
  const [notes, setNotes] = useState("");
  const intent = useRef<CashIntent | null>(null);
  const assets = useQuery({
    queryKey: ["assets"],
    queryFn: async () => (await api.get<Asset[]>("/assets")).data,
  });
  const selected = assets.data?.find((asset) => asset.id === selectedId);
  const movements = useQuery({
    queryKey: ["assets", selectedId, "movements"],
    queryFn: async () =>
      (await api.get<AssetMovement[]>(`/assets/${selectedId}/movements`)).data,
    enabled: selectedId !== null,
  });
  const maintenance = useQuery({
    queryKey: ["assets", selectedId, "maintenance"],
    queryFn: async () =>
      (await api.get<Maintenance[]>(`/assets/${selectedId}/maintenance`)).data,
    enabled: selectedId !== null,
  });
  const mutation = useMutation({
    mutationFn: (action: MutationAction) => api.post(action.path, action.body),
    onSuccess: (_, action) => {
      toast.success(
        t(
          action.action === "create"
            ? "assetSaved"
            : action.action === "movement"
              ? "assetMovementSaved"
              : "maintenanceSaved",
        ),
      );
      setDrawer(null);
      if (action.action === "create") {
        setName("");
        setUnit("");
      }
      if (action.action === "movement") {
        setQuantity("");
        setHolder("");
        setReason("");
        intent.current = null;
      }
      if (action.action === "maintenance") setNotes("");
      client.invalidateQueries({ queryKey: ["assets"] });
      client.invalidateQueries({ queryKey: ["operations"] });
    },
    onError: () => {
      client.invalidateQueries({ queryKey: ["assets"] });
    },
  });
  const validText = (value: string, max = 500) =>
    !!value.trim() && value.trim().length <= max;
  const needsHolder = kind === "issue" || kind === "return";
  const validMove =
    parseWholeQuantity(quantity) !== null &&
    validText(reason) &&
    (!needsHolder || validText(holder, 120));
  function show(action: Drawer, assetId?: number) {
    if (assetId !== undefined) setSelectedId(assetId);
    setDrawer(action);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (drawer === "create" && validText(name, 120) && validText(unit, 30))
      mutation.mutate({
        action: drawer,
        path: "/assets",
        body: { name: name.trim(), category, unit: unit.trim() },
      });
    else if (drawer === "movement" && selectedId && validMove) {
      const count = parseWholeQuantity(quantity);
      const holderValue = needsHolder ? holder.trim() : null;
      intent.current = reconcileCashIntent(intent.current, [
        selectedId,
        kind,
        count,
        holderValue,
        reason.trim(),
      ]);
      mutation.mutate({
        action: drawer,
        path: `/assets/${selectedId}/movements`,
        body: {
          kind,
          quantity: count,
          holder: holderValue,
          reason: reason.trim(),
          request_id: intent.current.id,
        },
      });
    } else if (drawer === "maintenance" && selectedId && validText(notes))
      mutation.mutate({
        action: drawer,
        path: `/assets/${selectedId}/maintenance`,
        body: { status: maintenanceStatus, notes: notes.trim() },
      });
  }
  const holders = (movements.data ?? []).reduce<Record<string, number>>(
    (result, movement) => {
      if (
        movement.holder &&
        (movement.kind === "issue" || movement.kind === "return")
      )
        result[movement.holder] =
          (result[movement.holder] ?? 0) +
          (movement.kind === "issue" ? movement.quantity : -movement.quantity);
      return result;
    },
    {},
  );
  const title =
    drawer === "create"
      ? "newAsset"
      : drawer === "movement"
        ? "assetMovement"
        : drawer === "maintenance"
          ? "addMaintenance"
          : "assetHistory";
  return (
    <>
      <PageHead title={t("assets")} description={t("assetsIntro")}>
        <button
          id="asset-create-action"
          className="btn btn-primary"
          disabled={mutation.isPending}
          onClick={() => show("create")}
        >
          {t("newAsset")}
        </button>
      </PageHead>
      <div className="workspace-tabs" role="tablist" aria-label={t("assets")}>
        <button
          role="tab"
          aria-selected={tab === "assets"}
          aria-controls="assets-panel"
          id="assets-tab"
          onClick={() => setTab("assets")}
        >
          {t("assetsTab")}
        </button>
        <button
          role="tab"
          aria-selected={tab === "maintenance"}
          aria-controls="maintenance-panel"
          id="maintenance-tab"
          onClick={() => setTab("maintenance")}
        >
          {t("maintenanceTab")}
        </button>
      </div>
      {assets.isPending ? (
        <Loading />
      ) : assets.isError ? (
        <ErrorBox error={assets.error} retry={() => assets.refetch()} />
      ) : !assets.data.length ? (
        <section className="panel">
          <Empty title={t("noAssets")} />
        </section>
      ) : tab === "assets" ? (
        <div
          className="asset-grid"
          role="tabpanel"
          id="assets-panel"
          aria-labelledby="assets-tab"
        >
          {assets.data.map((asset) => (
            <article className="panel asset-card" key={asset.id}>
              <div className="v2-row">
                <h2>{asset.name}</h2>
                <span className="badge cancelled">{t(asset.category)}</span>
              </div>
              <p className="v2-note">
                #{asset.id} · {asset.unit}
              </p>
              <div className="asset-counts">
                <div>
                  <span>{t("availableCount")}</span>
                  <strong>{asset.available}</strong>
                </div>
                <div>
                  <span>{t("issuedCount")}</span>
                  <strong>{asset.issued}</strong>
                </div>
              </div>
              <div className="action-toolbar">
                <button
                  className="btn btn-primary"
                  disabled={mutation.isPending}
                  onClick={() => show("movement", asset.id)}
                >
                  {t("assetMovement")}
                </button>
                <button
                  className="btn btn-light"
                  onClick={() => show("audit", asset.id)}
                >
                  {t("historyTab")}
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <section
          className="panel v2-panel"
          role="tabpanel"
          id="maintenance-panel"
          aria-labelledby="maintenance-tab"
        >
          <div className="action-toolbar">
            <label htmlFor="maintenance-asset">
              {t("selectAsset")}
              <select
                id="maintenance-asset"
                value={selectedId ?? ""}
                onChange={(e) =>
                  setSelectedId(e.target.value ? Number(e.target.value) : null)
                }
              >
                <option value="">{t("selectAsset")}</option>
                {assets.data.map((asset) => (
                  <option value={asset.id} key={asset.id}>
                    {asset.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              id="maintenance-create-action"
              className="btn btn-primary"
              disabled={!selectedId || mutation.isPending}
              onClick={() => show("maintenance")}
            >
              {t("addMaintenance")}
            </button>
          </div>
          {selectedId &&
            (maintenance.isPending ? (
              <Loading />
            ) : maintenance.isError ? (
              <ErrorBox
                error={maintenance.error}
                retry={() => maintenance.refetch()}
              />
            ) : !maintenance.data?.length ? (
              <Empty title={t("noMaintenance")} />
            ) : (
              <ul className="cash-movement-list">
                {maintenance.data.map((entry) => (
                  <li key={entry.id}>
                    <div>
                      <strong>
                        {t(
                          entry.status === "in_progress"
                            ? "requestInProgress"
                            : entry.status,
                        )}
                      </strong>
                      <p>{entry.notes}</p>
                      <small>
                        {entry.actor} ·{" "}
                        {entry.created_at.replace("T", " ").slice(0, 19)}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            ))}
        </section>
      )}
      <ActionDrawer
        open={drawer !== null}
        title={t(title)}
        onClose={() => setDrawer(null)}
        pending={mutation.isPending}
      >
        {selected && drawer !== "create" && (
          <div className="drawer-context">
            <strong>{selected.name}</strong>
            <span>
              {t("availableCount")}: {selected.available} · {t("issuedCount")}:{" "}
              {selected.issued}
            </span>
          </div>
        )}
        {drawer === "audit" ? (
          <>
            {movements.isPending ? (
              <Loading />
            ) : movements.isError ? (
              <ErrorBox
                error={movements.error}
                retry={() => movements.refetch()}
              />
            ) : !movements.data?.length ? (
              <Empty title={t("noAssetMovements")} />
            ) : (
              <ul className="cash-movement-list">
                {movements.data.map((movement) => (
                  <li key={movement.id}>
                    <div>
                      <strong>
                        {t(movement.kind)} · {movement.quantity}{" "}
                        {selected?.unit}
                      </strong>
                      <p>{movement.reason}</p>
                      <small>
                        {movement.holder &&
                          `${t("holder")}: ${movement.holder} · `}
                        {movement.actor} ·{" "}
                        {movement.created_at.replace("T", " ").slice(0, 19)}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {Object.entries(holders)
              .filter(([, count]) => count > 0)
              .map(([owner, count]) => (
                <p className="v2-note" key={owner}>
                  {t("holder")}: {owner} · {count}
                </p>
              ))}
          </>
        ) : (
          <form className="v2-form" onSubmit={submit}>
            <fieldset className="v2-fields" disabled={mutation.isPending}>
              {drawer === "create" ? (
                <>
                  <label htmlFor="asset-name">
                    {t("assetName")}
                    <input
                      id="asset-name"
                      required
                      maxLength={120}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                  <label htmlFor="asset-category">
                    {t("assetCategory")}
                    <select
                      id="asset-category"
                      value={category}
                      onChange={(e) =>
                        setCategory(e.target.value as typeof category)
                      }
                    >
                      {(["utensil", "equipment", "uniform"] as const).map(
                        (value) => (
                          <option key={value} value={value}>
                            {t(value)}
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                  <label htmlFor="asset-unit">
                    {t("assetUnit")}
                    <input
                      id="asset-unit"
                      required
                      maxLength={30}
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                    />
                  </label>
                  <button
                    className="btn btn-primary"
                    disabled={!validText(name, 120) || !validText(unit, 30)}
                  >
                    {t(mutation.isPending ? "saving" : "newAsset")}
                  </button>
                </>
              ) : drawer === "movement" ? (
                <>
                  <label htmlFor="asset-movement-kind">
                    {t("movementKind")}
                    <select
                      id="asset-movement-kind"
                      value={kind}
                      onChange={(e) => setKind(e.target.value as typeof kind)}
                    >
                      {(
                        ["receive", "issue", "return", "write_off"] as const
                      ).map((value) => (
                        <option key={value} value={value}>
                          {t(value)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label htmlFor="asset-quantity">
                    {t("wholeQuantity")}
                    <input
                      id="asset-quantity"
                      inputMode="numeric"
                      required
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                    />
                  </label>
                  {needsHolder && (
                    <label className="v2-wide" htmlFor="asset-holder">
                      {t("holder")}
                      <input
                        id="asset-holder"
                        required
                        maxLength={120}
                        value={holder}
                        onChange={(e) => setHolder(e.target.value)}
                      />
                    </label>
                  )}
                  <p className="v2-note v2-wide">{t("holderHelp")}</p>
                  <label className="v2-wide" htmlFor="asset-reason">
                    {t("reason")}
                    <textarea
                      id="asset-reason"
                      required
                      maxLength={500}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                  <p className="v2-note v2-wide">{t("movementRetry")}</p>
                  <button className="btn btn-primary" disabled={!validMove}>
                    {t(mutation.isPending ? "saving" : "recordMovement")}
                  </button>
                </>
              ) : (
                drawer === "maintenance" && (
                  <>
                    <label htmlFor="maintenance-status">
                      {t("status")}
                      <select
                        id="maintenance-status"
                        value={maintenanceStatus}
                        onChange={(e) =>
                          setMaintenanceStatus(
                            e.target.value as typeof maintenanceStatus,
                          )
                        }
                      >
                        <option value="scheduled">{t("scheduled")}</option>
                        <option value="in_progress">
                          {t("requestInProgress")}
                        </option>
                        <option value="completed">{t("completed")}</option>
                      </select>
                    </label>
                    <label className="v2-wide" htmlFor="maintenance-notes">
                      {t("maintenanceNotes")}
                      <textarea
                        id="maintenance-notes"
                        required
                        maxLength={500}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                      />
                    </label>
                    <button
                      className="btn btn-primary"
                      disabled={!validText(notes)}
                    >
                      {t(mutation.isPending ? "saving" : "addMaintenance")}
                    </button>
                  </>
                )
              )}
            </fieldset>
          </form>
        )}
        {mutation.isError && (
          <p className="inline-error" role="alert">
            {errorMessage(mutation.error)}
          </p>
        )}
      </ActionDrawer>
    </>
  );
}
