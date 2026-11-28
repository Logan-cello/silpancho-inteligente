import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { api, errorMessage } from "./api";
import type { Evaluation, EvaluationMetrics } from "./types";
import { Empty, ErrorBox, Loading, useFormat } from "./ui";

function EvaluationReview({ evaluation }: { evaluation: Evaluation }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [decision, setDecision] = useState<"accepted" | "rejected">("accepted");
  const [rating, setRating] = useState(3);
  const [notes, setNotes] = useState("");
  const review = useMutation({
    mutationFn: () =>
      api.post(`/evaluations/${evaluation.id}/review`, {
        decision,
        rating,
        notes: notes.trim(),
      }),
    onSuccess: () => {
      toast.success(t("reviewSaved"));
      client.invalidateQueries({ queryKey: ["evaluations"] });
      client.invalidateQueries({ queryKey: ["evaluation-metrics"] });
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (
      Number.isInteger(rating) &&
      rating >= 1 &&
      rating <= 5 &&
      notes.length <= 2000
    )
      review.mutate();
  }
  if (evaluation.status !== "success" || !evaluation.advice)
    return <p className="v2-note">{t("noAiReview")}</p>;
  if (evaluation.decision !== "pending")
    return (
      <div className="saved-review" role="status">
        <strong>
          {t(evaluation.decision)} · {evaluation.rating}/5
        </strong>
        <p>{evaluation.notes}</p>
        <small>
          {t("reviewedBy")}: {evaluation.reviewed_by}
        </small>
      </div>
    );
  return (
    <form onSubmit={submit} className="v2-form review-form">
      <h3>{t("reviewPending")}</h3>
      <fieldset disabled={review.isPending} className="v2-fields">
        <label>
          {t("decision")}
          <select
            value={decision}
            onChange={(e) =>
              setDecision(e.target.value as "accepted" | "rejected")
            }
          >
            <option value="accepted">{t("accepted")}</option>
            <option value="rejected">{t("rejected")}</option>
          </select>
        </label>
        <label>
          {t("rating")}
          <input
            required
            type="number"
            min="1"
            max="5"
            step="1"
            value={rating}
            onChange={(e) => setRating(Number(e.target.value))}
          />
        </label>
        <label className="v2-wide">
          {t("notes")}
          <textarea
            maxLength={2000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
          />
        </label>
        <button className="btn btn-primary">
          {t(review.isPending ? "saving" : "humanReview")}
        </button>
      </fieldset>
      {review.isError && (
        <p role="alert" className="inline-error">
          {errorMessage(review.error)}
        </p>
      )}
    </form>
  );
}

export default function Evaluations() {
  const { t, i18n } = useTranslation();
  const { number, money } = useFormat();
  const client = useQueryClient();
  const records = useQuery({
    queryKey: ["evaluations"],
    queryFn: async () => (await api.get<Evaluation[]>("/evaluations")).data,
  });
  const metrics = useQuery({
    queryKey: ["evaluation-metrics"],
    queryFn: async () =>
      (await api.get<EvaluationMetrics>("/evaluations/metrics")).data,
  });
  const create = useMutation({
    mutationFn: async () =>
      (
        await api.post<Evaluation>(
          "/evaluations",
          { language: i18n.language === "en" ? "en" : "es" },
          { timeout: 60000 },
        )
      ).data,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["evaluations"] });
      client.invalidateQueries({ queryKey: ["evaluation-metrics"] });
    },
  });
  const counts: [keyof EvaluationMetrics, string][] = [
    ["attempts", "attempts"],
    ["successes", "successes"],
    ["unavailable", "unavailableAttempts"],
    ["reviewed", "reviewedCount"],
    ["accepted", "accepted"],
    ["rejected", "rejected"],
  ];
  return (
    <section className="panel v2-panel evaluation-panel">
      <div className="v2-section-head">
        <p className="eyebrow">{t("savedEvidence")}</p>
        <h2>{t("evaluations")}</h2>
        <p>{t("evaluationIntro")}</p>
      </div>
      <p className="v2-note">{t("evaluateWarning")}</p>
      <p className="v2-note">{t("optionalGroq")}</p>
      <button
        className="btn btn-primary"
        onClick={() => create.mutate()}
        disabled={create.isPending}
      >
        {t(create.isPending ? "askingGroq" : "createEvaluation")}
      </button>
      {create.isPending && <Loading />}
      {create.isError && (
        <p role="alert" className="inline-error">
          {errorMessage(create.error, "groq")}
        </p>
      )}
      {create.isSuccess && (
        <p
          role="status"
          className={`v2-result ${create.data.status === "unavailable" ? "inline-error" : ""}`}
        >
          {t(
            create.data.status === "success"
              ? "savedEvidence"
              : "aiUnavailable",
          )}{" "}
          #{create.data.id}
        </p>
      )}
      {metrics.isPending ? (
        <Loading />
      ) : metrics.isError ? (
        <ErrorBox error={metrics.error} retry={() => metrics.refetch()} />
      ) : (
        <div className="evidence-metrics">
          {counts.map(([key, label]) => (
            <div key={key}>
              <span>{t(label)}</span>
              <strong>{number(metrics.data[key] ?? 0)}</strong>
            </div>
          ))}
          <div>
            <span>{t("averageLatency")}</span>
            <strong>
              {metrics.data.average_latency_ms == null
                ? "—"
                : `${number(metrics.data.average_latency_ms, 1)} ms`}
            </strong>
          </div>
          <div>
            <span>{t("acceptanceRate")}</span>
            <strong>
              {metrics.data.acceptance_rate == null
                ? "—"
                : `${number(metrics.data.acceptance_rate, 1)}%`}
            </strong>
          </div>
        </div>
      )}
      <p className="v2-note">{t("metricsHelp")}</p>
      {records.isPending ? (
        <Loading />
      ) : records.isError ? (
        <ErrorBox error={records.error} retry={() => records.refetch()} />
      ) : !records.data.length ? (
        <Empty title={t("noEvaluations")} />
      ) : (
        <div className="evaluation-history">
          {records.data.map((record) => (
            <details
              className="evaluation-record"
              key={record.id}
              open={create.data?.id === record.id || undefined}
            >
              <summary>
                <strong>
                  #{record.id} ·{" "}
                  {t(record.status === "success" ? "success" : "aiUnavailable")}
                </strong>
                <span>
                  {record.created_at.replace("T", " ").slice(0, 19)} ·{" "}
                  {record.language.toUpperCase()} ·{" "}
                  {t(
                    record.decision === "pending"
                      ? "reviewPending"
                      : record.decision,
                  )}
                </span>
              </summary>
              <p className="snapshot-code">
                {t("snapshot")}: <code>{record.context_hash}</code>
                <br />
                {t("latency")}: {number(record.latency_ms, 1)} ms
              </p>
              <div className="recommendation-grid saved-comparison">
                <div>
                  <h3>{t("baseline")}</h3>
                  <p>{record.baseline.summary}</p>
                  <ul>
                    {record.baseline.actions.map((action, index) => (
                      <li key={index}>{action}</li>
                    ))}
                  </ul>
                  {record.baseline.products && (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>{t("product")}</th>
                            <th>{t("recipeCost")}</th>
                            <th>{t("suggestedPrice")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {record.baseline.products.map((product) => (
                            <tr key={product.id}>
                              <td>
                                {t(product.id, { defaultValue: product.name })}
                              </td>
                              <td>{money(product.cost)}</td>
                              <td>{money(product.suggested_price)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
                <div>
                  <h3>{t("groqTitle")}</h3>
                  {record.status === "success" && record.advice ? (
                    <>
                      <p>{record.advice.summary}</p>
                      <ul>
                        {record.advice.actions.map((action, index) => (
                          <li key={index}>{action}</li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p className="inline-error">{t("aiUnavailable")}</p>
                  )}
                </div>
              </div>
              <EvaluationReview evaluation={record} />
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
