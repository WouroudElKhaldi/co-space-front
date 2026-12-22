import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Icon } from "@/components/ui/icon";
import { Photo } from "@/components/ui/photo";
import { eventPhoto, SITE_PHOTO, spreadCovers } from "@/content/photos";
import { HomeShell } from "@/features/home/components/home-shell";
import { InsidePlan } from "@/features/home/components/inside-plan";
import { RoomIndex } from "@/features/home/components/room-index";
import { SpacesGallery } from "@/features/home/components/spaces-gallery";
import { listEvents } from "@/features/events/service";
import { cityOf, dayNumber, monthName, timeOf, titleOf, weekday } from "@/features/events/components/format";
import type { EventItem } from "@/features/events/components/types";
import type { DetailFloor } from "@/features/spaces/components/detail-types";
import type { SpaceItem } from "@/features/spaces/components/types";
import { getSpaceDetail, listSpaces } from "@/features/spaces/service";
import { Link } from "@/i18n/navigation";
import "@/styles/pages/home.css";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  return { title: { absolute: t("title") }, description: t("description") };
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const lang = locale === "ar" ? "ar" : "en";
  const t = await getTranslations("home");

  const [{ items }, shubbak, events] = await Promise.all([
    listSpaces({ limit: 8, locale: lang }),
    getSpaceDetail("shubbak", null).catch(() => null),
    listEvents({ limit: 6, locale: lang }),
  ]);
  const spaces = spreadCovers(JSON.parse(JSON.stringify(items)) as SpaceItem[]);
  const floors = shubbak ? (JSON.parse(JSON.stringify(shubbak.floors)) as DetailFloor[]) : [];
  const rules = shubbak?.houseRules.filter((r) => r.locale === lang).sort((a, b) => a.position - b.position) ?? [];
  // One event for each day, so the three shown are not from the same evening.
  const seen = new Set<string>();
  const soon = (JSON.parse(JSON.stringify(events.items)) as EventItem[]).filter((e) => (seen.has(e.day!) ? false : (seen.add(e.day!), true))).slice(0, 3);

  return (
    <main id="main" data-page="home" className="p-home">
      <HomeShell>
        <section className="sec today">
          <SpacesGallery spaces={spaces} title={t("today.title")} />
        </section>

        <section className="sec rooms">
          <div className="split rise">
            <h2 className="lg">{t("kinds.title")}</h2>
            <p className="lead">{t("kinds.lead")}</p>
          </div>
          <RoomIndex />
        </section>

        {floors.length > 0 && (
          <section className="sec inside">
            <InsidePlan floors={floors} slug="shubbak">
              <h2 className="lg">{t("inside.title")}</h2>
              <p className="lead">{t("inside.lead")}</p>
            </InsidePlan>
          </section>
        )}

        <div className="vista">
          <Photo src={SITE_PHOTO.aboutLights} sizes="100vw" />
        </div>

        {rules.length > 0 && (
          <section className="sec tipsec">
            <div className="split rise">
              <h2 className="lg">{t("tips.title")}</h2>
              <p className="lead" style={{ maxWidth: "24em" }}>
                {t("tips.lead")}
              </p>
            </div>
            <ul className="tipl rise">
              {rules.slice(0, 4).map((r) => (
                <li key={r.position}>{r.text}</li>
              ))}
            </ul>
          </section>
        )}

        {soon.length > 0 && (
          <section className="sec soon">
            <div className="split rise">
              <h2 className="lg">{t("events.title")}</h2>
              <Link className="more" href="/events">
                <span>{t("events.all")}</span>
                <Icon name="arrow" flip />
              </Link>
            </div>
            <ul className="nights">
              {soon.map((e) => (
                <li key={e.id} className="rise">
                  <Link href="/events">
                    <span className="day">
                      <b className="num">{dayNumber(e.startsAt)}</b>
                      {monthName(e.startsAt, lang)}
                    </span>
                    <h3 className="md">{titleOf(e, lang)}</h3>
                    <p>
                      {weekday(e.startsAt, lang)}, <span className="num">{timeOf(e.startsAt, lang)}</span>
                      <br />
                      {e.spaceName}, {cityOf(e, lang)}
                    </p>
                    <span className="ph">
                      <Photo src={eventPhoto(e)} sizes="(max-width: 900px) 100vw, 22vw" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </HomeShell>
    </main>
  );
}
