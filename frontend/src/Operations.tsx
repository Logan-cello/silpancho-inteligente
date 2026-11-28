import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { api } from "./api";
import type { OperationsSummary, Role } from "./types";
import { ErrorBox, Loading, PageHead, useFormat } from "./ui";

function todayLaPaz() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/La_Paz",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
export default function OperationsPage({ role }: { role: Role }) {
  const { t } = useTranslation();
  const { money } = useFormat();
  const [date, setDate] = useState(todayLaPaz);
  const report = useQuery({
    queryKey: ["operations", date],
    queryFn: async () =>
      (
        await api.get<OperationsSummary>("/operations/summary", {
          params: { date },
        })
      ).data,
  });
  const data = report.data;
  const metrics = data && [
    ["orderCount", data.orders, false],
    ["cancelledOrders", data.cancelled_orders, false],
    ["unrecordedOrders", data.unrecorded_orders, false],
    ["cashNet", data.cash_net_centavos, true],
    ["qrNet", data.qr_net_centavos, true],
    ["sessionsOpened", data.sessions_opened, false],
    ["sessionsClosed", data.sessions_closed, false],
    ["closingDifferences", data.closing_difference_centavos, true],
    ...(role === "admin"
      ? [
          ["expense", data.expense_centavos, true],
          ["withdrawal", data.withdrawal_centavos, true],
          ["pendingRequests", data.pending_requests, false],
          ["pendingIncidents", data.pending_incidents, false],
          ["maintenancePending", data.maintenance_pending, false],
        ]
      : []),
  ];
  return (
    <>
      <PageHead title={t("operationsPage")} description={t("operationsIntro")}>
        <Link to="/cash" className="btn btn-primary">
          {t("cashPage")}
        </Link>
      </PageHead>
      <div className="panel report-toolbar">
        <label htmlFor="operations-date">
          {t("reportDate")}
          <input
            id="operations-date"
            type="date"
            value={date}
            required
            onChange={(e) => {
              if (e.target.value) setDate(e.target.value);
            }}
          />
        </label>
        <span className="badge ready">
          {t(role === "admin" ? "allScope" : "ownScope")}
        </span>
      </div>
      {report.isPending ? (
        <Loading />
      ) : report.isError ? (
        <ErrorBox error={report.error} retry={() => report.refetch()} />
      ) : (
        <>
          <div className="cash-metrics operations-metrics">
            {metrics?.map(([label, value, isMoney]) => (
              <div className="cash-metric" key={String(label)}>
                <span>{t(String(label))}</span>
                <strong>
                  {isMoney
                    ? money(Number(value ?? 0) / 100)
                    : String(value ?? 0)}
                </strong>
              </div>
            ))}
          </div>
          <section className="panel v2-panel">
            <h2>
              {t("grossCollected")} / {t("refundedTotal")}
            </h2>
            <div className="table-wrap">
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
                  {(["cash", "qr"] as const).map((method) => (
                    <tr key={method}>
                      <th>{t(method)}</th>
                      <td>
                        {money(
                          (data?.[`${method}_collected_centavos`] ?? 0) / 100,
                        )}
                      </td>
                      <td>
                        {money(
                          (data?.[`${method}_refunded_centavos`] ?? 0) / 100,
                        )}
                      </td>
                      <td>
                        {money((data?.[`${method}_net_centavos`] ?? 0) / 100)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="v2-note">{t("qrDisclaimer")}</p>
          </section>
          {role === "admin" && (
            <div className="action-toolbar">
              <Link className="btn btn-light" to="/replenishment">
                {t("replenishment")}
              </Link>
              <Link className="btn btn-light" to="/incidents">
                {t("incidents")}
              </Link>
              <Link className="btn btn-light" to="/assets">
                {t("assets")}
              </Link>
            </div>
          )}
        </>
      )}
    </>
  );
}
