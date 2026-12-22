"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Panel, Tiles, type Tile } from "@/components/site/dash-parts";

type Stats = {
  days: { date: string; signups: number; bookings: number; requests: number; spacesSubmitted: number }[];
  totals: { users: number; approvedSpaces: number; bookingsThisWeek: number; bookingsLastWeek: number };
  topSpaces: { slug: string; nameEn: string; nameAr: string | null; bookings: number }[];
};

/** The numbers behind the desk, asked for again on every tick. An old answer stays up if a new one fails. */
export function useAdminStats(tick: number) {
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
  return { stats, failed };
}

/** The headline numbers: what waits for the team first, then the platform. */
export function AdminTiles({ stats, waiting, messages }: { stats: Stats | null; waiting: number | null; messages: number | null }) {
  const t = useTranslations("admin");
  const change = (() => {
    if (!stats) return null;
    const { bookingsThisWeek: now, bookingsLastWeek: before } = stats.totals;
    if (before === 0) return now > 0 ? { text: t("stats.new"), cls: "up" } : null;
    const pct = Math.round(((now - before) / before) * 100);
    if (pct === 0) return { text: "=", cls: "" };
    return { text: `${pct > 0 ? "▲" : "▼"} ${Math.abs(pct) > 200 ? ">200" : Math.abs(pct)}%`, cls: pct > 0 ? "up" : "down" };
  })();
  const tiles: Tile[] = [
    { label: t("tileSpaces"), value: waiting ?? "–", hot: Boolean(waiting) },
    { label: t("tileMessages"), value: messages === null ? "–" : messages >= 50 ? "50+" : messages, hot: Boolean(messages) },
    { label: t("stats.users"), value: stats?.totals.users ?? "–" },
    { label: t("stats.spaces"), value: stats?.totals.approvedSpaces ?? "–" },
    { label: t("stats.week"), value: stats?.totals.bookingsThisWeek ?? "–", note: change && <em className={`num ${change.cls}`}>{change.text}</em> },
  ];
  return <Tiles label={t("stats.title")} tiles={tiles} />;
}

/** The last two weeks and the busiest spaces. */
export function AdminCharts({ stats, failed }: { stats: Stats | null; failed: boolean }) {
  const t = useTranslations("admin.stats");
  const locale = useLocale();
  if (!stats) return failed ? <p className="note bad" role="alert">{t("failed")}</p> : null;
  const { days, topSpaces } = stats;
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
      <div className="duo even">
        <Panel title={t("bookings")}>
          <div className="bars stack" role="img" aria-label={t("bookingsAria", { total: sum("bookings"), asked: sum("requests") })}>
            {days.map((d, i) => (
              <div key={d.date} className={`bar ${d.date === today ? "today" : ""}`} title={`${dayName(d.date, { weekday: "short", day: "numeric", month: "short" })}: ${d.bookings} (${d.requests} ${t("asked")})`}>
                <em className="num">{d.bookings || ""}</em>
                <i style={{ "--v": d.bookings / maxBookings } as React.CSSProperties}><b style={{ height: `${d.bookings ? (d.requests / d.bookings) * 100 : 0}%` }} /></i>
                {label(d, i)}
              </div>
            ))}
          </div>
          <p className="legend"><span><i style={{ background: "var(--hot)" }} />{t("instant")}</span><span><i style={{ background: "var(--ink)" }} />{t("asked")}</span></p>
        </Panel>
        <Panel title={t("people")}>
          <div className="bars" role="img" aria-label={t("peopleAria", { total: sum("signups") })}>
            {days.map((d, i) => (
              <div key={d.date} className={`bar ${d.date === today ? "today" : ""}`} title={`${dayName(d.date, { weekday: "short", day: "numeric", month: "short" })}: ${d.signups}`}>
                <em className="num">{d.signups || ""}</em>
                <i style={{ "--v": d.signups / maxSignups } as React.CSSProperties} />
                {label(d, i)}
              </div>
            ))}
          </div>
        </Panel>
      </div>
      {topSpaces.length > 0 && (
        <Panel title={t("top")} className="leaders">
          <ol>
            {topSpaces.map((s) => (
              <li key={s.slug}>
                <span>{(locale === "ar" && s.nameAr) || s.nameEn}</span>
                <i style={{ width: `${(s.bookings / topMax) * 100}%` }} />
                <b className="num">{s.bookings}</b>
              </li>
            ))}
          </ol>
        </Panel>
      )}
    </>
  );
}
