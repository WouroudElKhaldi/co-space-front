import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Photo } from "@/components/ui/photo";
import { SITE_PHOTO } from "@/content/photos";
import { DayPreview } from "@/features/owners/components/day-preview";
import { PlanEditor } from "@/features/owners/components/plan-editor";
import { Link } from "@/i18n/navigation";
import "@/styles/pages/owners.css";

const STEPS = [
  ["send", SITE_PHOTO.ownersKeyboard],
  ["check", SITE_PHOTO.ownersHighFive],
  ["open", SITE_PHOTO.ownersLoft],
] as const;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "owners" });
  return { title: t("meta"), description: t("hero.lead") };
}

export default async function OwnersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("owners");

  return (
    <main id="main" className="p-owners">
      <section className="own">
        <div className="tx">
          <h1 className="xl">{t("hero.title")}</h1>
          <p className="lead">{t("hero.lead")}</p>
          <span className="chips">
            <a className="btn" href="#draw">{t("hero.draw")}</a>
            <Link className="btn soft" href="/contact?topic=listing">{t("hero.talk")}</Link>
          </span>
        </div>
        <div className="ph">
          <Photo src={SITE_PHOTO.ownersCafe} sizes="(max-width: 900px) 100vw, 50vw" priority />
        </div>
      </section>

      <div className="hd" id="draw" style={{ paddingTop: "clamp(3.5rem,7vw,7rem)" }}>
        <h2 className="lg">{t("draw.title")}</h2>
        <p className="lead">{t("draw.lead")}</p>
      </div>
      <PlanEditor />

      <section className="sec">
        <div className="split">
          <h2 className="lg">{t("day.title")}</h2>
          <p className="lead" style={{ maxWidth: "22em" }}>{t("day.lead")}</p>
        </div>
        <DayPreview />
      </section>

      <section className="sec" style={{ paddingTop: 0 }}>
        <div className="three">
          {STEPS.map(([k, src]) => (
            <article key={k}>
              <div className="im"><Photo src={src} sizes="(max-width: 900px) 100vw, 33vw" /></div>
              <div className="t">
                <h3 className="md">{t(`steps.${k}.title`)}</h3>
                <p>{t(`steps.${k}.text`)}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="sec cta">
        <h2 className="lg">{t("cta.title")}</h2>
        <Link className="btn" style={{ background: "#2a0e19", color: "#fff1e6" }} href="/contact?topic=listing">{t("cta.button")}</Link>
      </section>
    </main>
  );
}
