"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { money } from "@/features/spaces/components/types";

type Overview = {
  currency: string;
  totals: { todayBookings: number; todayPeople: number; weekBookings: number; weekRevenueCents: number; waitingForAnswer: number };
  upcoming: { id: string; spaceSlug: string; spaceName: string; memberName: string; roomName: string | null; startsAt: string; endsAt: string; people: number; status: string }[];
  reviews: { spaceSlug: string; spaceName: string; rating: number; text: string | null; memberName: string; createdAt: string }[];
};

/** Numbers and the next things to deal with, across all of an owner's spaces. It shows nothing until the data arrives. */
export function StudioOverview() {
  const t = useTranslations("studio.overview");
  const locale = useLocale();
  const [data, setData] = useState<Overview | null>(null);

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch(`/api/v1/studio/overview?locale=${locale}`)
        .then((r) => (r.ok ? (r.json() as Promise<Overview>) : null))
        .then((d) => live && d && setData(d))
        .catch(() => {});
    void load();
    const id = setInterval(load, 30000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [locale]);

  if (!data) return null;
  const { totals: x } = data;
  const when = (iso: string) => new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  const tiles: [string, string, boolean?][] = [
    [t("today"), String(x.todayBookings)],
    [t("people"), String(x.todayPeople)],
    [t("week"), money(x.weekRevenueCents, data.currency, locale)],
    [t("waiting"), String(x.waitingForAnswer), x.waitingForAnswer > 0],
  ];

  return (
    <section className="ov" aria-label={t("title")}>
      <div className="ovt">
        {tiles.map(([label, value, hot]) => (
          <div key={label} className={hot ? "tile hot" : "tile"}>
            <b className="num">{value}</b>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <div className="duo">
        <div className="box">
          <h2>{t("coming")}</h2>
          {data.upcoming.length === 0 && <p className="note">{t("nothing")}</p>}
          <ul>
            {data.upcoming.map((b) => (
              <li key={b.id}>
                <div>
                  <b>{b.memberName}</b>
                  <span>
                    {b.spaceName}
                    {b.roomName ? ` · ${b.roomName}` : ""}
                  </span>
                </div>
                <div className="r">
                  <span>{when(b.startsAt)}</span>
                  {b.status === "held" && <i className="st held">{t("held")}</i>}
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="box">
          <h2>{t("reviews")}</h2>
          {data.reviews.length === 0 && <p className="note">{t("noReviews")}</p>}
          <ul>
            {data.reviews.map((r, i) => (
              <li key={i}>
                <div>
                  <b>
                    {r.memberName} <span className="star">{"★".repeat(Math.round(r.rating))}</span>
                  </b>
                  {r.text && <span>{r.text}</span>}
                </div>
                <Link href={`/studio/${r.spaceSlug}`}>{r.spaceName}</Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
