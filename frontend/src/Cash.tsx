import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  ArrowDownLeft,
  Banknote,
  QrCode,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, readSession } from "./api";
import {
  parseCentavos,
  reconcileCashIntent,
  type CashIntent,
} from "./cashAmounts";
import ActionDrawer from "./ActionDrawer";
import type { CashSession, CashMovement } from "./types";
import { Empty, ErrorBox, Loading, PageHead, useFormat } from "./ui";

type Action = {
  kind: "open" | "movement" | "close";
  path: string;
  body: Record<string, unknown>;
};

function CashReport({ session }: { session: CashSession }) {
  const { t } = useTranslation();
  const { money } = useFormat();
  const amount = (value: number) => money(value / 100);
  return (
    <>
      <div className="cash-metrics">
        {[
          ["openingAmount", session.opening_centavos, Wallet],
          ["expectedCash", session.expected_cash_centavos, Banknote],
          ["cashNet", session.cash_net_centavos, ArrowDownLeft],
          ["qrNet", session.qr_net_centavos, QrCode],
        ].map(([label, value, Icon]) => {
          const Symbol = Icon as typeof Wallet;
          return (
            <div className="cash-metric" key={String(label)}>
              <span>
                <Symbol size={18} />
                {t(String(label))}
              </span>
              <strong>{amount(Number(value))}</strong>
            </div>
          );
        })}
      </div>
      <p className="v2-note">{t("cashEquation")}</p>
      <div className="info-banner">{t("qrDisclaimer")}</div>
      <div className="table-wrap cash-breakdown">
        <table>
          <thead>
            <tr>
              <th>{t("paymentMethod")}</th>
              <th>{t("grossCollected")}</th>
              <th>{t("refundedTotal")}</th>
              <th>{t("netCollected")}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>{t("cash")}</th>
              <td>{amount(session.cash_collected_centavos)}</td>
              <td>{amount(session.cash_refunded_centavos)}</td>
              <td>{amount(session.cash_net_centavos)}</td>
            </tr>
            <tr>
              <th>{t("qr")}</th>
              <td>{amount(session.qr_collected_centavos)}</td>
              <td>{amount(session.qr_refunded_centavos)}</td>
              <td>{amount(session.qr_net_centavos)}</td>
            </tr>
            <tr>
              <th>{t("income")}</th>
              <td colSpan={3}>{amount(session.income_centavos)}</td>
            </tr>
            <tr>
              <th>{t("expense")}</th>
              <td colSpan={3}>{amount(session.expense_centavos)}</td>
            </tr>
            <tr>
              <th>{t("withdrawal")}</th>
              <td colSpan={3}>{amount(session.withdrawal_centavos)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {session.status === "closed" && (
        <div
          className={`cash-closing-result ${session.difference_centavos ? "has-difference" : ""}`}
        >
          <strong>{t("savedClosing")}</strong>
          <span>
            {t("counted")}: {amount(session.counted_centavos ?? 0)}
          </span>
          <span>
            {t("difference")}: {amount(session.difference_centavos ?? 0)}
          </span>
          <p>{session.closing_reason}</p>
          <small>
            {t("closedBy")}: {session.closed_by} ·{" "}
            {session.closed_at?.replace("T", " ").slice(0, 19)}
          </small>
        </div>
      )}
      <h3 className="v2-subhead">{t("cashMovements")}</h3>
      {!session.movements.length ? (
        <p className="v2-note">{t("noCashMovements")}</p>
      ) : (
        <ul className="cash-movement-list">
          {session.movements.map((movement) => (
            <li key={movement.id}>
              <div>
                <strong>{t(movement.kind)}</strong>
                <p>{movement.reason}</p>
                <small>
                  {movement.actor} ·{" "}
                  {movement.created_at.replace("T", " ").slice(0, 19)}
                </small>
              </div>
              <strong>
                {movement.kind === "income" ? "+" : "−"}
                {amount(movement.amount_centavos)}
              </strong>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function CashPage() {
  const { t } = useTranslation();
  const { money } = useFormat();
  const client = useQueryClient();
  const admin = readSession()?.user.role === "admin";
  const [tab, setTab] = useState<"current" | "history">("current");
  const [drawer, setDrawer] = useState<Action["kind"] | null>(null);
  const [target, setTarget] = useState<CashSession | null>(null);
  const [opening, setOpening] = useState("");
  const [openingReason, setOpeningReason] = useState("");
  const [kind, setKind] = useState<CashMovement["kind"]>(
    admin ? "expense" : "income",
  );
  const [movementAmount, setMovementAmount] = useState("");
  const [movementReason, setMovementReason] = useState("");
  const [counted, setCounted] = useState("");
  const [closingReason, setClosingReason] = useState("");
  const [validation, setValidation] = useState("");
  const intent = useRef<CashIntent | null>(null);
  const current = useQuery({
    queryKey: ["cash", "current"],
    queryFn: async () =>
      (await api.get<CashSession | null>("/cash/current")).data,
    refetchInterval: 5000,
  });
  const history = useQuery({
    queryKey: ["cash", "sessions"],
    queryFn: async () => (await api.get<CashSession[]>("/cash/sessions")).data,
    refetchInterval: 10000,
  });
  const refresh = () => client.invalidateQueries({ queryKey: ["cash"] });
  const mutation = useMutation({
    mutationFn: async (action: Action) =>
      (await api.post<CashSession>(action.path, action.body)).data,
    onSuccess: (_, action) => {
      toast.success(
        t(
          action.kind === "open"
            ? "cashOpened"
            : action.kind === "close"
              ? "cashClosedToast"
              : "movementSaved",
        ),
      );
      if (action.kind === "open") {
        setOpening("");
        setOpeningReason("");
      }
      if (action.kind === "movement") {
        setMovementAmount("");
        setMovementReason("");
        intent.current = null;
      }
      if (action.kind === "close") {
        setCounted("");
        setClosingReason("");
      }
      setDrawer(null);
      refresh();
      client.invalidateQueries({ queryKey: ["orders"] });
      client.invalidateQueries({ queryKey: ["operations"] });
    },
    onError: () => {
      refresh();
    },
  });
  const validReason = (reason: string) =>
    reason.trim().length > 0 && reason.trim().length <= 500;
  function submit(event: FormEvent, action: Action["kind"]) {
    event.preventDefault();
    setValidation("");
    const value = parseCentavos(
      action === "open"
        ? opening
        : action === "close"
          ? counted
          : movementAmount,
    );
    const reason = (
      action === "open"
        ? openingReason
        : action === "close"
          ? closingReason
          : movementReason
    ).trim();
    if (value === null || (action === "movement" && value === 0)) {
      setValidation(t("invalidCashAmount"));
      return;
    }
    if (!validReason(reason)) {
      setValidation(t("invalidInput"));
      return;
    }
    if (action === "open")
      mutation.mutate({
        kind: action,
        path: "/cash/sessions",
        body: { opening_centavos: value, reason },
      });
    else if (target) {
      if (action === "movement") {
        intent.current = reconcileCashIntent(intent.current, [
          target.id,
          kind,
          value,
          reason,
        ]);
        mutation.mutate({
          kind: action,
          path: `/cash/sessions/${target.id}/movements`,
          body: {
            kind,
            amount_centavos: value,
            reason,
            request_id: intent.current.id,
          },
        });
      } else
        mutation.mutate({
          kind: action,
          path: `/cash/sessions/${target.id}/close`,
          body: { counted_centavos: value, reason },
        });
    }
  }
  function show(action: Action["kind"]) {
    setTarget(current.data ?? null);
    setDrawer(action);
    setValidation("");
  }
  const countedValue = parseCentavos(counted);
  const title =
    drawer === "open"
      ? "openCash"
      : drawer === "close"
        ? "closeCash"
        : "cashMovements";
  return (
    <>
      <PageHead
        eyebrow={t("cashTracking")}
        title={t("cashPage")}
        description={t(admin ? "cashIntro" : "ownCashHelp")}
      >
        <button
          className="btn btn-light"
          onClick={() => refresh()}
          disabled={mutation.isPending}
        >
          <RefreshCw size={16} />
          {t("refreshCash")}
        </button>
      </PageHead>
      <div className="workspace-tabs" role="tablist" aria-label={t("cashPage")}>
        <button
          role="tab"
          id="cash-current-tab"
          aria-selected={tab === "current"}
          aria-controls="cash-current-panel"
          onClick={() => setTab("current")}
        >
          {t("currentTab")}
        </button>
        <button
          role="tab"
          id="cash-history-tab"
          aria-selected={tab === "history"}
          aria-controls="cash-history-panel"
          onClick={() => setTab("history")}
        >
          {t("historyTab")}
        </button>
      </div>
      {tab === "current" ? (
        <section
          role="tabpanel"
          id="cash-current-panel"
          aria-labelledby="cash-current-tab"
          className="panel v2-panel"
        >
          {current.isPending ? (
            <Loading />
          ) : current.isError ? (
            <ErrorBox error={current.error} retry={() => current.refetch()} />
          ) : !current.data ? (
            <div className="compact-empty-action">
              <Wallet size={32} />
              <h2>{t("noCashSession")}</h2>
              <p className="v2-note">{t("cashOpenHelp")}</p>
              <button
                id="cash-open-action"
                className="btn btn-primary"
                onClick={() => show("open")}
              >
                {t("openCash")}
              </button>
            </div>
          ) : (
            <>
              <div className="v2-row">
                <div className="v2-section-head">
                  <h2>{t("cashSession", { id: current.data.id })}</h2>
                  <p>
                    {t("responsible")}: {current.data.opened_by} ·{" "}
                    {current.data.opened_at.replace("T", " ").slice(0, 19)}
                  </p>
                </div>
                <span className="badge ready">{t("cashOpen")}</span>
              </div>
              <div className="action-toolbar">
                <button
                  id="cash-movement-action"
                  className="btn btn-light"
                  onClick={() => show("movement")}
                >
                  {t("recordMovement")}
                </button>
                <button
                  id="cash-close-action"
                  className="btn btn-primary"
                  onClick={() => show("close")}
                >
                  {t("closeCash")}
                </button>
              </div>
              {!admin && <p className="v2-note">{t("adminCashOnly")}</p>}
              <CashReport session={current.data} />
            </>
          )}
        </section>
      ) : (
        <section
          role="tabpanel"
          id="cash-history-panel"
          aria-labelledby="cash-history-tab"
          className="panel v2-panel"
        >
          <div className="v2-section-head">
            <h2>{t("cashHistory")}</h2>
          </div>
          {history.isPending ? (
            <Loading />
          ) : history.isError ? (
            <ErrorBox error={history.error} retry={() => history.refetch()} />
          ) : !history.data?.length ? (
            <Empty title={t("noCashHistory")} />
          ) : (
            <div className="cash-history">
              {history.data.map((session) => (
                <details className="history-order" key={session.id}>
                  <summary>
                    <strong>{t("cashSession", { id: session.id })}</strong>
                    <span
                      className={`badge ${session.status === "open" ? "ready" : "cancelled"}`}
                    >
                      {t(session.status === "open" ? "cashOpen" : "cashClosed")}
                    </span>
                    <small>
                      {session.opened_at.replace("T", " ").slice(0, 19)} ·{" "}
                      {session.opened_by}
                    </small>
                  </summary>
                  <p className="v2-note">
                    {t("openingReason")}: {session.opening_reason}
                  </p>
                  <CashReport session={session} />
                </details>
              ))}
            </div>
          )}
        </section>
      )}
      <ActionDrawer
        open={drawer !== null}
        title={t(title)}
        onClose={() => setDrawer(null)}
        pending={mutation.isPending}
      >
        {drawer === "open" ? (
          <form className="v2-form" onSubmit={(event) => submit(event, "open")}>
            <p className="v2-note">{t("cashOpenHelp")}</p>
            <fieldset className="v2-fields" disabled={mutation.isPending}>
              <label htmlFor="cash-opening">
                {t("openingCash")}
                <input
                  id="cash-opening"
                  inputMode="decimal"
                  placeholder="200.00"
                  required
                  value={opening}
                  onChange={(e) => setOpening(e.target.value)}
                />
              </label>
              <label htmlFor="opening-reason">
                {t("openingReason")}
                <input
                  id="opening-reason"
                  required
                  maxLength={500}
                  value={openingReason}
                  onChange={(e) => setOpeningReason(e.target.value)}
                />
              </label>
              <button
                className="btn btn-primary"
                disabled={
                  parseCentavos(opening) === null || !validReason(openingReason)
                }
              >
                {t(mutation.isPending ? "saving" : "openCash")}
              </button>
            </fieldset>
          </form>
        ) : drawer === "movement" ? (
          <form
            className="v2-form"
            onSubmit={(event) => submit(event, "movement")}
          >
            <p className="v2-note">{t("movementRetry")}</p>
            <fieldset className="v2-fields" disabled={mutation.isPending}>
              <label htmlFor="movement-kind">
                {t("movementKind")}
                <select
                  id="movement-kind"
                  value={kind}
                  onChange={(e) =>
                    setKind(e.target.value as CashMovement["kind"])
                  }
                >
                  {(admin
                    ? ["income", "expense", "withdrawal"]
                    : ["income"]
                  ).map((value) => (
                    <option key={value} value={value}>
                      {t(value)}
                    </option>
                  ))}
                </select>
              </label>
              <label htmlFor="movement-amount">
                {t("amountBs")}
                <input
                  id="movement-amount"
                  inputMode="decimal"
                  required
                  value={movementAmount}
                  onChange={(e) => setMovementAmount(e.target.value)}
                />
              </label>
              <label className="v2-wide" htmlFor="movement-reason">
                {t("reason")}
                <input
                  id="movement-reason"
                  maxLength={500}
                  required
                  value={movementReason}
                  onChange={(e) => setMovementReason(e.target.value)}
                />
              </label>
              <button
                className="btn btn-primary"
                disabled={
                  !parseCentavos(movementAmount) || !validReason(movementReason)
                }
              >
                {t(mutation.isPending ? "saving" : "recordMovement")}
              </button>
            </fieldset>
          </form>
        ) : (
          drawer === "close" && (
            <form
              className="v2-form"
              onSubmit={(event) => submit(event, "close")}
            >
              <p className="v2-note">{t("closingWarning")}</p>
              <fieldset className="v2-fields" disabled={mutation.isPending}>
                <label htmlFor="cash-counted">
                  {t("countedCash")}
                  <input
                    id="cash-counted"
                    inputMode="decimal"
                    required
                    value={counted}
                    onChange={(e) => setCounted(e.target.value)}
                  />
                </label>
                <p className="cash-difference" aria-live="polite">
                  {t("difference")}:{" "}
                  <strong>
                    {countedValue === null
                      ? "—"
                      : money(
                          (countedValue -
                            (current.data?.expected_cash_centavos ??
                              target?.expected_cash_centavos ??
                              0)) /
                            100,
                        )}
                  </strong>
                </p>
                <label className="v2-wide" htmlFor="closing-reason">
                  {t("closingReason")}
                  <textarea
                    id="closing-reason"
                    required
                    maxLength={500}
                    value={closingReason}
                    onChange={(e) => setClosingReason(e.target.value)}
                  />
                </label>
                <button
                  className="btn btn-primary"
                  disabled={
                    countedValue === null || !validReason(closingReason)
                  }
                >
                  {t(mutation.isPending ? "saving" : "closeCash")}
                </button>
              </fieldset>
            </form>
          )
        )}
        {validation && (
          <p className="inline-error" role="alert">
            {validation}
          </p>
        )}
        {mutation.isError && (
          <p className="inline-error cash-error" role="alert">
            {errorMessage(mutation.error, "cash")}
          </p>
        )}
      </ActionDrawer>
    </>
  );
}
