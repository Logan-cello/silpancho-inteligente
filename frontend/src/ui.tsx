import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  ArrowUpRight,
  LoaderCircle,
  UtensilsCrossed,
} from "lucide-react";
import { errorMessage } from "./api";

export function useFormat() {
  const { i18n } = useTranslation();
  const locale = i18n.language === "en" ? "en-US" : "es-BO";
  return {
    money: (value: number) =>
      `Bs ${new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}`,
    number: (value: number, digits = 0) =>
      new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(
        value,
      ),
  };
}
export function Brand() {
  const { t } = useTranslation();
  return (
    <div className="brand">
      <span className="brand-mark">
        <UtensilsCrossed size={22} strokeWidth={1.5} />
      </span>
      <div>
        <span className="brand-small">SILPANCHERÍA</span>
        <strong>
          El Valle<span>®</span>
        </strong>
        <small>{t("brand")}</small>
      </div>
    </div>
  );
}
export function LanguageSwitch() {
  const { t, i18n } = useTranslation();
  return (
    <div className="language" aria-label={t("language")}>
      {(["es", "en"] as const).map((lng) => (
        <button
          key={lng}
          type="button"
          aria-label={lng === "es" ? "Español" : "English"}
          aria-pressed={i18n.language === lng}
          className={i18n.language === lng ? "active" : ""}
          onClick={() => i18n.changeLanguage(lng)}
        >
          {lng.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
export function PageHead({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children}
    </div>
  );
}
export function Loading() {
  const { t } = useTranslation();
  return (
    <div className="state-box" role="status">
      <LoaderCircle className="spin" size={25} />
      <p>{t("loading")}</p>
    </div>
  );
}
export function ErrorBox({
  error,
  retry,
}: {
  error?: unknown;
  retry?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="error-box" role="alert">
      <AlertCircle size={23} />
      <div>
        <strong>{t("unavailable")}</strong>
        <p>{error ? errorMessage(error) : t("unavailableHint")}</p>
      </div>
      {retry && (
        <button className="btn btn-light" onClick={retry}>
          {t("retry")}
        </button>
      )}
    </div>
  );
}
export function Empty({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <UtensilsCrossed size={23} />
      </span>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
    </div>
  );
}
export function Status({ status }: { status: string }) {
  const { t } = useTranslation();
  return (
    <span className={`badge ${status}`}>
      <i />
      {t(status)}
    </span>
  );
}
export function SectionTitle({
  title,
  aside,
}: {
  title: string;
  aside?: ReactNode;
}) {
  return (
    <div className="section-title">
      <h2>{title}</h2>
      {aside}
    </div>
  );
}
export function DetailLink({ children }: { children: ReactNode }) {
  return (
    <span className="detail-link">
      {children}
      <ArrowUpRight size={15} />
    </span>
  );
}
export function translatedLocation(
  location: string,
  t: (key: string, options?: Record<string, unknown>) => string,
) {
  if (location === "Para llevar") return t("takeaway");
  const match = /^Mesa (\d+)$/.exec(location);
  return match ? t("table", { number: match[1] }) : location;
}
