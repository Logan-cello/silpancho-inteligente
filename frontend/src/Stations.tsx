import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check, ChefHat, Clock3, RefreshCw, Wine } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "./api";
import { productImage } from "./media";
import type { OrderLine } from "./types";
import {
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Status,
  translatedLocation,
} from "./ui";

export default function StationsPage({ area }: { area: "Cocina" | "Barra" }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["orders"],
    queryFn: async () => (await api.get<OrderLine[]>("/orders")).data,
    refetchInterval: 3000,
  });
  const mutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) =>
      api.patch(`/orders/lines/${id}`, { status }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["orders"] });
      toast.success(t("statusSaved"));
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const lines =
    query.data?.filter((line) => line.area === area && !line.cancelled) ?? [];
  const Icon = area === "Cocina" ? ChefHat : Wine;
  return (
    <>
      <PageHead
        eyebrow={t("kitchenAndBar")}
        title={t(area === "Cocina" ? "stationKitchen" : "stationBar")}
        description={t("stationsIntro")}
      >
        <button
          className="btn btn-light"
          onClick={() => query.refetch()}
          disabled={query.isFetching}
        >
          <RefreshCw size={16} className={query.isFetching ? "spin" : ""} />
          {t("refresh")}
        </button>
      </PageHead>
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ErrorBox error={query.error} retry={() => query.refetch()} />
      ) : !lines.length ? (
        <div className="panel">
          <Empty
            title={t("noStationOrders")}
            description={t("noStationOrdersHint")}
          />
        </div>
      ) : (
        <div className="station-board">
          {(["pending", "preparing", "ready"] as const).map((status) => (
            <section className="station-column" key={status}>
              <div className="station-column-head">
                <Status status={status} />
                <span>
                  {lines.filter((line) => line.status === status).length}
                </span>
              </div>
              {lines
                .filter((line) => line.status === status)
                .map((line) => (
                  <article className={`ticket ticket-${status}`} key={line.id}>
                    <div className="ticket-heading">
                      <strong>#{String(line.order_id).padStart(3, "0")}</strong>
                      <span>{translatedLocation(line.location, t)}</span>
                    </div>
                    <div className="ticket-content">
                      <img
                        src={productImage(line.product_id)}
                        alt=""
                        aria-hidden="true"
                        className="ticket-thumb"
                      />
                      <span className="ticket-quantity">{line.quantity}×</span>
                      <h2>{t(line.product_id, { defaultValue: line.name })}</h2>
                    </div>
                    <div className="ticket-meta">
                      <Icon size={14} />
                      {t(area === "Cocina" ? "kitchen" : "bar")}
                      <span />
                      <Clock3 size={13} />
                      {line.created_at?.replace("T", " ").slice(11, 16)}
                    </div>
                    {status !== "ready" && (
                      <button
                        className={`btn ${status === "pending" ? "btn-light" : "btn-primary"}`}
                        disabled={mutation.isPending}
                        onClick={() =>
                          mutation.mutate({
                            id: line.id,
                            status:
                              status === "pending" ? "preparing" : "ready",
                          })
                        }
                      >
                        {status === "preparing" && <Check size={16} />}
                        {t(
                          mutation.isPending &&
                            mutation.variables.id === line.id
                            ? "updating"
                            : status === "pending"
                              ? "startPreparing"
                              : "markReady",
                        )}
                      </button>
                    )}
                  </article>
                ))}
            </section>
          ))}
        </div>
      )}
    </>
  );
}
