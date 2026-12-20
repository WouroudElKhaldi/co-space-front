import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Photo } from "@/components/ui/photo";
import { SITE_PHOTO } from "@/content/photos";
import { EventsBrowser } from "@/features/events/components/events-browser";
import { monthShape, todayInBeirut } from "@/features/events/components/format";
import type { EventItem } from "@/features/events/components/types";
import { eventCalendar, listEvents } from "@/features/events/service";
import { Link } from "@/i18n/navigation";
import "@/styles/pages/events.css";

// Seat counts and today's date change, so this page is built for each visit.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "events" });
  return { title: t("meta"), description: t("lead") };
}

export default async function EventsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("events");
  const today = todayInBeirut();
  const month = today.slice(0, 7);
  const shape = monthShape(month);
  const lang = locale === "ar" ? "ar" : "en";

  const [list, calendar] = await Promise.all([
    listEvents({ limit: 50, from: today, to: shape.last, locale: lang }),
    eventCalendar({ month }),
  ]);
  // The event closest in time leads the page; with none left this month, the next one at all.
  const lead = list.items[0] ?? (await listEvents({ limit: 1, locale: lang })).items[0] ?? null;

  return (
    <main id="main" className="p-events">
      <div className="hd">
        <h1 className="xl">{t("title")}</h1>
        <p className="lead">{t("lead")}</p>
      </div>

      <EventsBrowser featured={(lead as EventItem | null) ?? null} initial={JSON.parse(JSON.stringify(list))} initialCalendar={calendar.days} initialMonth={month} />

      <section className="give">
        <div className="tx">
          <h2 className="lg">{t("give.title")}</h2>
          <p className="lead">{t("give.lead")}</p>
          <ul>
            <li>
              <span>{t("give.hall")}</span>
              <span>{t("give.people", { count: 60 })}</span>
            </li>
            <li>
              <span>{t("give.workshop")}</span>
              <span>{t("give.people", { count: 16 })}</span>
            </li>
            <li>
              <span>{t("give.salon")}</span>
              <span>{t("give.people", { count: 8 })}</span>
            </li>
          </ul>
          <Link className="btn" href="/contact?topic=event">
            {t("give.pitch")}
          </Link>
        </div>
        <div className="ph" style={{ position: "relative" }}>
          <Photo src={SITE_PHOTO.eventsHall} sizes="(max-width: 820px) 100vw, 50vw" />
        </div>
      </section>
    </main>
  );
}
