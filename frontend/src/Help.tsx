import { useTranslation } from "react-i18next";
import {
  BookOpen,
  ChefHat,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import { PageHead, SectionTitle } from "./ui";

export default function HelpPage() {
  const { t } = useTranslation();
  return (
    <>
      <PageHead
        eyebrow="SILPANCHERÍA EL VALLE"
        title={t("help")}
        description={t("helpIntro")}
      />
      <section className="panel help-panel">
        <SectionTitle title={t("guideTitle")} />
        <div className="guide-grid">
          {[ShoppingBag, ChefHat, Sparkles].map((Icon, index) => (
            <div className="guide-step" key={index}>
              <span>
                <Icon size={22} />
              </span>
              <strong>0{index + 1}</strong>
              <p>{t(`guideStep${index + 1}`)}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="panel help-panel">
        <SectionTitle
          title={t("officialDemo")}
          aside={<BookOpen size={22} />}
        />
        <div className="info-banner">
          <ShieldCheck size={22} />
          <p>{t("demoWarning")}</p>
        </div>
        <ol className="demo-steps">
          <li>{t("demo1")}</li>
          <li>{t("demo2")}</li>
          <li>{t("demo3")}</li>
        </ol>
        <div className="demo-result">{t("demoResult")}</div>
      </section>
      <p className="account-note">
        <ShieldCheck size={17} />
        {t("accountHelp")}
      </p>
      <section className="panel v2-panel">
        <h2>{t("helpV2")}</h2>
        <ul className="v2-help">
          {[
            "helpMovements",
            "helpOrders",
            "helpEvidence",
            "helpSecurity",
            "helpLocal",
          ].map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ul>
      </section>
    </>
  );
}
