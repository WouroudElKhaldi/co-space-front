import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Icon } from "@/components/ui/icon";
import { Photo } from "@/components/ui/photo";
import { eventPhoto, spreadCovers } from "@/content/photos";
import { HomeShell } from "@/features/home/components/home-shell";
import { InsidePlan } from "@/features/home/components/inside-plan";
import { RoomIndex } from "@/features/home/components/room-index";
import { SpacesFan } from "@/features/home/components/spaces-fan";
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
    listSpaces({ limit: 6, locale: lang }),
    getSpaceDetail("shubbak", null).catch(() => null),
    listEvents({ limit: 6, locale: lang }),
  ]);
  const spaces = spreadCovers(JSON.parse(JSON.stringify(items)) as SpaceItem[]);
  const shubbakPhoto = spaces.find((s) => s.slug === "shubbak")?.cover?.url;
  const floors = shubbak ? (JSON.parse(JSON.stringify(shubbak.floors)) as DetailFloor[]) : [];
  const rules = shubbak?.houseRules.filter((r) => r.locale === lang).sort((a, b) => a.position - b.position) ?? [];
  // One event for each day, so the three shown are not from the same evening.
  const seen = new Set<string>();
  const soon = (JSON.parse(JSON.stringify(events.items)) as EventItem[]).filter((e) => (seen.has(e.day!) ? false : (seen.add(e.day!), true))).slice(0, 3);

  return (
    <main id="main" data-page="home" className="p-home">
      <HomeShell>
        <section className="sec today">
          <div className="split rise">
            <h2 className="lg">{t("today.title")}</h2>
            <Link className="more" href="/spaces">
              <span>{t("today.all")}</span>
              <Icon name="arrow" flip />
            </Link>
          </div>
          <SpacesFan spaces={spaces} />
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

        {rules.length > 0 && (
          <section className="sec tipsec">
            <div className="pic rise">
              {shubbakPhoto && <Photo src={shubbakPhoto} sizes="(max-width: 900px) 100vw, 40vw" />}
              <div>
                <h2 className="lg">{t("tips.title")}</h2>
                <p>{t("tips.lead")}</p>
              </div>
            </div>
            <ul className="tipl rise">
              {rules.slice(0, 4).map((r) => (
                <li key={r.position}>
                  <Icon name="check" />
                  <p>{r.text}</p>
                </li>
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
              {soon.map((e, i) => (
                <li key={e.id} className="rise" style={{ "--i": i } as React.CSSProperties}>
                  <Link href="/events">
                    <span className="ph">
                      <Photo src={eventPhoto(e)} sizes="(max-width: 900px) 84vw, 32vw" />
                      <span className="day">
                        <b className="num">{dayNumber(e.startsAt)}</b>
                        {monthName(e.startsAt, lang)}
                      </span>
                    </span>
                    <h3>{titleOf(e, lang)}</h3>
                    <p>
                      {weekday(e.startsAt, lang)}, <span className="num">{timeOf(e.startsAt, lang)}</span> · {e.spaceName}, {cityOf(e, lang)}
                    </p>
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
