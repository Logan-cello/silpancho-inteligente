import Evaluations from "./Evaluations";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  CheckCheck,
  Scale,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { api, errorMessage } from "./api";
import type { Recommendation } from "./types";
import { ErrorBox, Loading, PageHead, useFormat } from "./ui";

function Review({ identity }: { identity: string }) {
  const { t } = useTranslation();
  const [reviewed, setReviewed] = useState(false);
  return (
    <div className="human-review">
      <label>
        <input
          type="checkbox"
          checked={reviewed}
          onChange={(e) => setReviewed(e.target.checked)}
          id={`review-${identity}`}
        />
        <span>{t("review")}</span>
      </label>
      {reviewed && (
        <p role="status">
          <CheckCheck size={16} />
          {t("reviewed")}
        </p>
      )}
    </div>
  );
}

export default function InsightsPage() {
  const { t, i18n } = useTranslation();
  const { money, number } = useFormat();
  const language = i18n.language === "en" ? "en" : "es";
  const baseline = useQuery({
    queryKey: ["baseline", language],
    queryFn: async () =>
      (
        await api.get<Recommendation>("/recommendation/baseline", {
          params: { language },
        })
      ).data,
  });
  const groq = useMutation({
    mutationFn: async () =>
      (
        await api.post<Recommendation>(
          "/recommendation/groq",
          { language: i18n.language === "en" ? "en" : "es" },
          { timeout: 60000 },
        )
      ).data,
  });
  return (
    <>
      <PageHead
        eyebrow={t("administration")}
        title={t("insights")}
        description={t("insightsIntro")}
      />
      <div className="human-banner">
        <ShieldCheck size={27} />
        <div>
          <strong>{t("humanControl")}</strong>
          <p>{t("humanWarning")}</p>
        </div>
      </div>
      <Evaluations />
      <h2 className="v2-subhead">{t("unsavedPreview")}</h2>
      <div className="recommendation-grid">
        <section className="panel recommendation">
          <span className="recommendation-icon">
            <Scale size={24} />
          </span>
          <p className="eyebrow">{t("baselineTag")}</p>
          <h2>{t("baseline")}</h2>
          <p className="section-description">{t("baselineIntro")}</p>
          {baseline.isPending ? (
            <Loading />
          ) : baseline.isError ? (
            <ErrorBox error={baseline.error} retry={() => baseline.refetch()} />
          ) : (
            <>
              <div className="recommendation-result">
                <h3>{t("recommendationResult")}</h3>
                <p>{baseline.data.summary}</p>
                <ul>
                  {baseline.data.actions.map((action, index) => (
                    <li key={index}>{action}</li>
                  ))}
                </ul>
              </div>
              {baseline.data.products && (
                <div className="table-wrap">
                  <table className="comparison-table">
                    <thead>
                      <tr>
                        <th>{t("product")}</th>
                        <th>{t("recipeCost")}</th>
                        <th>{t("grossMargin")}</th>
                        <th>{t("suggestedPrice")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {baseline.data.products.map((product) => (
                        <tr key={product.id}>
                          <td>
                            {t(product.id, { defaultValue: product.name })}
                          </td>
                          <td>{money(product.cost)}</td>
                          <td>
                            {number(
                              product.price
                                ? ((product.price - product.cost) /
                                    product.price) *
                                    100
                                : 0,
                              1,
                            )}
                            %
                          </td>
                          <td>
                            <strong>{money(product.suggested_price)}</strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="table-footnote">{t("marginHelp")}</p>
              <Review key={baseline.dataUpdatedAt} identity="baseline" />
            </>
          )}
        </section>
        <section className="panel recommendation groq-panel">
          <span className="recommendation-icon">
            <Sparkles size={24} />
          </span>
          <p className="eyebrow">{t("groqTag")}</p>
          <h2>{t("groqTitle")}</h2>
          <p className="section-description">{t("groqIntro")}</p>
          <p className="groq-key-note">{t("optionalGroq")}</p>
          <button
            className="btn btn-primary"
            disabled={groq.isPending}
            onClick={() => groq.mutate()}
          >
            <Sparkles size={17} />
            {t(groq.isPending ? "askingGroq" : "askGroq")}
            <ArrowRight size={16} />
          </button>
          {groq.isPending && <Loading />}
          {groq.isError && (
            <div className="inline-error groq-error" role="alert">
              {errorMessage(groq.error, "groq")}
            </div>
          )}
          {groq.isSuccess && (
            <>
              <div className="recommendation-result">
                <h3>{t("recommendationResult")}</h3>
                <p>{groq.data.summary}</p>
                <ul>
                  {groq.data.actions.map((action, index) => (
                    <li key={index}>{action}</li>
                  ))}
                </ul>
              </div>
              <Review key={groq.submittedAt} identity="groq" />
            </>
          )}
        </section>
      </div>
    </>
  );
}
