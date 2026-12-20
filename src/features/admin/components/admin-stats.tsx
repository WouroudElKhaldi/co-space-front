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
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/v1/admin/stats")
      .then((r) => (r.ok ? (r.json() as Promise<Stats>) : null))
      .then((d) => {
        if (!live) return;
        if (d) setStats(d);
        setFailed(!d);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [tick]);
  if (!stats) {
    // Space is kept, so the page does not jump when the numbers arrive.
    return failed ? <p className="note bad" role="alert">{t("failed")}</p> : <ul className="tiles three" aria-hidden="true">{[0, 1, 2].map((i) => <li key={i}><b className="num">&nbsp;</b><span>&nbsp;</span></li>)}</ul>;
  }

  const { totals, days, topSpaces } = stats;
  const change = (() => {
    const { bookingsThisWeek: now, bookingsLastWeek: before } = totals;
    if (before === 0) return now > 0 ? { text: t("new"), cls: "up" } : null;
    const pct = Math.round(((now - before) / before) * 100);
    if (pct === 0) return { text: "=", cls: "" };
    return { text: `${pct > 0 ? "▲" : "▼"} ${Math.abs(pct) > 200 ? ">200" : Math.abs(pct)}%`, cls: pct > 0 ? "up" : "down" };
  })();
  const dayName = (iso: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...opts }).format(new Date(`${iso}T12:00:00Z`));
  const today = days.at(-1)?.date;
  /** The day of the month, with the month's name above its first bar and on a month change. */
  const label = (d: (typeof days)[number], i: number) => (
    <span className="num">
      {i === 0 || d.date.endsWith("-01") ? <small>{dayName(d.date, { month: "short" })}</small> : null}
      {d.date.slice(8)}
    </span>
  );
  const sum = (key: "bookings" | "requests" | "signups") => days.reduce((n, d) => n + d[key], 0);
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
          <span>{t("week")}{change && <em className={change.cls}> {change.text}</em>}</span>
        </li>
      </ul>
      <div className="charts">
        <section>
          <h2 className="md">{t("bookings")}</h2>
          <div className="bars stack" role="img" aria-label={t("bookingsAria", { total: sum("bookings"), asked: sum("requests") })}>
            {days.map((d, i) => (
              <div key={d.date} className={`bar ${d.date === today ? "today" : ""}`} title={`${dayName(d.date, { weekday: "short", day: "numeric", month: "short" })}: ${d.bookings} (${d.requests} ${t("asked")})`}>
                <em className="num">{d.bookings || ""}</em>
                <i style={{ height: `${(d.bookings / maxBookings) * 100}%` }}><b style={{ height: `${d.bookings ? (d.requests / d.bookings) * 100 : 0}%` }} /></i>
                {label(d, i)}
              </div>
            ))}
          </div>
          <p className="legend"><span><i style={{ background: "var(--hot)" }} />{t("instant")}</span><span><i style={{ background: "var(--ink)" }} />{t("asked")}</span></p>
        </section>
        <section>
          <h2 className="md">{t("people")}</h2>
          <div className="bars" role="img" aria-label={t("peopleAria", { total: sum("signups") })}>
            {days.map((d, i) => (
              <div key={d.date} className={`bar ${d.date === today ? "today" : ""}`} title={`${dayName(d.date, { weekday: "short", day: "numeric", month: "short" })}: ${d.signups}`}>
                <em className="num">{d.signups || ""}</em>
                <i style={{ height: `${(d.signups / maxSignups) * 100}%` }} />
                {label(d, i)}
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
