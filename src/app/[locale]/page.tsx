import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ROOM_KINDS } from "@/components/floor-plan/room-kinds";
import { Icon } from "@/components/ui/icon";
import { Photo } from "@/components/ui/photo";
import { ROOM_PHOTO } from "@/content/photos";
import { HomeShell } from "@/features/home/components/home-shell";
import { InsidePlan } from "@/features/home/components/inside-plan";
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

const MOSAIC: [string, string?][] = [["open", "big"], ["event", "wide"], ["plounge"], ["meeting"], ["lounge"], ["workshop", "wide"], ["pod"]];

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
  const tp = await getTranslations("plan");

  const [{ items }, shubbak, events] = await Promise.all([
    listSpaces({ limit: 6, locale: lang }),
    getSpaceDetail("shubbak", null).catch(() => null),
    listEvents({ limit: 6, locale: lang }),
  ]);
  const spaces = JSON.parse(JSON.stringify(items)) as SpaceItem[];
  const floors = shubbak ? (JSON.parse(JSON.stringify(shubbak.floors)) as DetailFloor[]) : [];
  const rules = shubbak?.houseRules.filter((r) => r.locale === lang).sort((a, b) => a.position - b.position) ?? [];
  // One event for each day, so the three shown are not from the same evening.
  const seen = new Set<string>();
  const soon = (JSON.parse(JSON.stringify(events.items)) as EventItem[]).filter((e) => (seen.has(e.day!) ? false : (seen.add(e.day!), true))).slice(0, 3);

  return (
    <main id="main" data-page="home" className="p-home">
      <HomeShell>
        <section className="sec">
          <div className="split rise">
            <h2 className="lg">{t("today.title")}</h2>
            <Link className="more" href="/spaces">
              <span>{t("today.all")}</span>
              <Icon name="arrow" flip />
            </Link>
          </div>
          <SpacesFan spaces={spaces} />
        </section>

        <section className="sec" style={{ paddingTop: 0 }}>
          <div className="split rise">
            <h2 className="lg">{t("kinds.title")}</h2>
            <p className="lead" style={{ maxWidth: "22em" }}>
              {t("kinds.lead")}
            </p>
          </div>
          <div className="mos rise">
            {MOSAIC.filter(([k]) => (ROOM_KINDS as readonly string[]).includes(k)).map(([k, c = ""]) => (
              <Link key={k} className={c} href={`/spaces?room=${k}`}>
                <Photo src={ROOM_PHOTO[k as keyof typeof ROOM_PHOTO]} sizes={c ? "(max-width: 900px) 100vw, 50vw" : "(max-width: 900px) 50vw, 25vw"} />
                <span>
                  {tp(`kinds.${k as "open"}`)}
                  <Icon name="arrow" flip />
                </span>
              </Link>
            ))}
          </div>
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
            <div className="posts two2 rise">
              {soon.map((e) => (
                <article key={e.id} className={`pst ${e.kind ? `k-${e.kind}` : ""}`}>
                  <Link className="im" href="/events" aria-label={titleOf(e, lang)} style={{ position: "relative", display: "block" }}>
                    <Photo src={e.coverUrl ?? ROOM_PHOTO.event} sizes="(max-width: 900px) 100vw, 50vw" />
                    <span className="dt">
                      <b className="num">{dayNumber(e.startsAt)}</b>
                      {monthName(e.startsAt, lang)}
                    </span>
                  </Link>
                  <div className="bd">
                    <h3>{titleOf(e, lang)}</h3>
                    <p>
                      {weekday(e.startsAt, lang)}, <span className="num">{timeOf(e.startsAt, lang)}</span>
                      <br />
                      {e.spaceName}, {cityOf(e, lang)}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}
      </HomeShell>
    </main>
  );
}
