"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

type Stats = {
  days: { date: string; signups: number; bookings: number; requests: number; spacesSubmitted: number }[];
  totals: { users: number; approvedSpaces: number; bookingsThisWeek: number; bookingsLastWeek: number };
  topSpaces: { slug: string; nameEn: string; nameAr: string | null; bookings: number }[];
};

/** The platform at a glance for the admin: totals, the last two weeks, and the busiest spaces. */
export function AdminStats({ tick }: { tick: number }) {
  const t = useTranslations("admin.stats");
  const locale = useLocale();
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/v1/admin/stats")
      .then((r) => (r.ok ? (r.json() as Promise<Stats>) : null))
      .then((d) => live && d && setStats(d))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [tick]);
  if (!stats) return null;

  const { totals, days, topSpaces } = stats;
  const delta = totals.bookingsLastWeek > 0 ? Math.round(((totals.bookingsThisWeek - totals.bookingsLastWeek) / totals.bookingsLastWeek) * 100) : null;
  const maxBookings = Math.max(1, ...days.map((d) => d.bookings));
  const maxSignups = Math.max(1, ...days.map((d) => d.signups));
  const topMax = Math.max(1, ...topSpaces.map((s) => s.bookings));

  return (
    <>
      <ul className="tiles three" aria-label={t("title")}>
        <li><b className="num">{totals.users}</b><span>{t("users")}</span></li>
        <li><b className="num">{totals.approvedSpaces}</b><span>{t("spaces")}</span></li>
        <li>
          <b className="num">{totals.bookingsThisWeek}</b>
          <span>{t("week")}{delta !== null && <em className={delta >= 0 ? "up" : "down"}> {delta >= 0 ? "▲" : "▼"} {Math.abs(delta)}%</em>}</span>
        </li>
      </ul>
      <div className="charts">
        <section>
          <h2 className="md">{t("bookings")}</h2>
          <div className="bars stack" role="img" aria-label={t("bookings")}>
            {days.map((d) => (
              <div key={d.date} className="bar" title={`${d.date}: ${d.bookings} (${d.requests} ${t("asked")})`}>
                <em className="num">{d.bookings || ""}</em>
                <i style={{ height: `${(d.bookings / maxBookings) * 100}%` }}><b style={{ height: `${d.bookings ? (d.requests / d.bookings) * 100 : 0}%` }} /></i>
                <span className="num">{d.date.slice(8)}</span>
              </div>
            ))}
          </div>
          <p className="legend"><span><i style={{ background: "var(--hot)" }} />{t("instant")}</span><span><i style={{ background: "var(--ink)" }} />{t("asked")}</span></p>
        </section>
        <section>
          <h2 className="md">{t("people")}</h2>
          <div className="bars" role="img" aria-label={t("people")}>
            {days.map((d) => (
              <div key={d.date} className="bar" title={`${d.date}: ${d.signups}`}>
                <em className="num">{d.signups || ""}</em>
                <i style={{ height: `${(d.signups / maxSignups) * 100}%` }} />
                <span className="num">{d.date.slice(8)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
      {topSpaces.length > 0 && (
        <section className="leaders">
          <h2 className="md">{t("top")}</h2>
          <ol>
            {topSpaces.map((s) => (
              <li key={s.slug}>
                <span>{(locale === "ar" && s.nameAr) || s.nameEn}</span>
                <i style={{ width: `${(s.bookings / topMax) * 100}%` }} />
                <b className="num">{s.bookings}</b>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}
