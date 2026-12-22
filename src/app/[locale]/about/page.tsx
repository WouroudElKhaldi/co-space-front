import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { DayTimeline } from "./day-timeline";
import { FloorPlan } from "@/components/floor-plan/floor-plan";
import { toPlanFloor } from "@/components/floor-plan/from-space";
import { PageCover } from "@/components/site/page-cover";
import { Photo } from "@/components/ui/photo";
import { DAY_PHOTO, SITE_PHOTO } from "@/content/photos";
import { getSpaceDetail } from "@/features/spaces/service";
import { Link } from "@/i18n/navigation";
import "@/styles/pages/about.css";

const HOURS = ["0800", "1000", "1300", "1600", "1900", "2200"] as const;
const WALL = [SITE_PHOTO.aboutDesk, SITE_PHOTO.aboutCoffee, SITE_PHOTO.aboutCafe];

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "about" });
  return { title: t("meta"), description: t("story.one") };
}

export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("about");
  const plan = await getTranslations("plan");
  // A real floor from the seed data, shown small and without names.
  const sample = await getSpaceDetail("shubbak", null).catch(() => null);
  const floor = sample?.floors[0] ? toPlanFloor(sample.floors[0], locale) : null;
  const taken = new Set(floor?.rooms.filter((_, i) => i % 3 === 1).map((r) => r.id));

  return (
    <main id="main" className="p-about">
      <PageCover photo={SITE_PHOTO.aboutLaughing} title={t("title")} lead={t("lead")}>
        <a href="#story">{t("tabs.story")}</a>
        <a href="#day">{t("tabs.day")}</a>
        <a href="#promise">{t("tabs.promise")}</a>
      </PageCover>

      <section className="sec st" id="story">
        <h2 className="lg rise">{t("story.title")}</h2>
        <div className="rise">
          <p className="lead">{t("story.one")}</p>
          <p className="lead">{t("story.two")}</p>
          <ol className="tl">
            <li>
              <b className="num">2024</b>
              <span>{t("story.y2024")}</span>
            </li>
            <li>
              <b className="num">2026</b>
              <span>{t("story.y2026")}</span>
            </li>
            <li>
              <b>{t("story.next")}</b>
              <span>{t("story.nextText")}</span>
            </li>
          </ol>
        </div>
        <div className="wall">
          {WALL.map((src) => (
            <div key={src}>
              <Photo src={src} sizes="33vw" />
            </div>
          ))}
        </div>
      </section>

      <section className="sec dayz" id="day">
        <div className="split">
          <h2 className="lg">{t("day.title")}</h2>
          <p className="lead" style={{ maxWidth: "22em" }}>
            {t("day.lead")}
          </p>
        </div>
        <DayTimeline label={t("day.title")} hours={HOURS.map((h, i) => ({ time: `${h.slice(0, 2)}:${h.slice(2)}`, text: t(`day.h${h}`), src: DAY_PHOTO[i]! }))} />
      </section>

      <section className="sec prom" id="promise">
        <article className="rise">
          <div className="v">{floor && <FloorPlan floor={floor} floorKey="about" label={plan("kinds.open")} view={{ mini: true, full: taken }} />}</div>
          <div className="t">
            <h3 className="md">{t("promise.plan.title")}</h3>
            <p>{t("promise.plan.text")}</p>
          </div>
        </article>
        <article className="rise" style={{ "--i": 1 } as React.CSSProperties}>
          <div className="v" style={{ background: "var(--p-green)" }}>
            <div className="rcp">
              <div>
                <span>{t("promise.price.desk")}</span>
                <span className="num">$12</span>
              </div>
              <div>
                <span>{t("promise.price.fees")}</span>
                <span className="num">$0</span>
              </div>
              <div>
                <span>{t("promise.price.pay")}</span>
                <span className="num">$12</span>
              </div>
            </div>
          </div>
          <div className="t">
            <h3 className="md">{t("promise.price.title")}</h3>
            <p>{t("promise.price.text")}</p>
          </div>
        </article>
        <article className="rise" style={{ "--i": 2 } as React.CSSProperties}>
          <div className="v" style={{ background: "var(--p-yellow)" }}>
            <ul className="tips" style={{ color: "#2a0e19" }}>
              <li>{t("promise.tips.a")}</li>
              <li>{t("promise.tips.b")}</li>
              <li>{t("promise.tips.c")}</li>
            </ul>
          </div>
          <div className="t">
            <h3 className="md">{t("promise.tips.title")}</h3>
            <p>{t("promise.tips.text")}</p>
          </div>
        </article>
      </section>

      <section className="sec end">
        <p className="md">
          {t("end.text")}
        </p>
        <span className="chips">
          <Link className="btn" href="/spaces">
            {t("end.find")}
          </Link>
          <Link className="btn soft" href="/contact">
            {t("end.hello")}
          </Link>
        </span>
      </section>
    </main>
  );
}
