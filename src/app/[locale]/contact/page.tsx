import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PlaceMap } from "@/components/map/place-map";
import { Icon } from "@/components/ui/icon";
import { Photo } from "@/components/ui/photo";
import { SITE_PHOTO } from "@/content/photos";
import { ContactForm } from "@/features/enquiries/components/contact-form";
import { TOPICS, type Topic } from "@/features/enquiries/topics";
import "@/styles/pages/contact.css";

const FAQ = ["pay", "cancel", "same", "month", "list"] as const;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "contact" });
  return { title: t("meta"), description: t("lead") };
}

export default async function ContactPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ topic?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { topic } = await searchParams;
  const t = await getTranslations("contact");
  const initial = TOPICS.find((k) => k === topic) as Topic | undefined;

  return (
    <main id="main" className="p-contact">
      <section className="hd">
        <div>
          <h1 className="xl">{t("title")}</h1>
          <p className="lead">{t("lead")}</p>
        </div>
        <dl>
          <div>
            <dt>{t("email")}</dt>
            <dd>
              <a href="mailto:hello@cospace.example">hello@cospace.example</a>
            </dd>
          </div>
          <div>
            <dt>{t("answer")}</dt>
            <dd>
              {t("days")}, <span className="num">09:00 – 18:00</span>
            </dd>
          </div>
          <div>
            <dt>{t("today")}</dt>
            <dd>{t("todayText")}</dd>
          </div>
        </dl>
      </section>

      <section className="ct">
        <div className="ph">
          <Photo src={SITE_PHOTO.contact} sizes="(max-width: 900px) 100vw, 40vw" priority />
        </div>
        <ContactForm initialTopic={initial} />
      </section>

      <section className="mpw">
        <div id="mp">
          <PlaceMap lng={35.8365} lat={34.4405} label={t("mapLabel")} />
        </div>
      </section>

      <section className="sec faq" id="faq">
        <h2 className="lg">{t("faq.title")}</h2>
        <div>
          {FAQ.map((k, i) => (
            <details key={k} open={i === 0}>
              <summary>
                {t(`faq.${k}.q`)}
                <Icon name="plus" />
              </summary>
              <p>{t(`faq.${k}.a`)}</p>
            </details>
          ))}
        </div>
      </section>
    </main>
  );
}
