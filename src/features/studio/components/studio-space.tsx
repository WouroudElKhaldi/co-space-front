"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader, Panel, Tiles, TilesLoading, type Tile } from "@/components/site/dash-parts";
import { Icon } from "@/components/ui/icon";
import { clockOf } from "@/components/ui/clock";
import { addDays, dayIn } from "@/components/ui/day";
import { PlanEditor } from "@/features/owners/components/plan-editor";
import { type Access, may } from "@/features/team/types";
import { Link, useRouter } from "@/i18n/navigation";

type Row = {
  id: string;
  roomNameEn: string;
  roomNameAr: string | null;
  seats: number;
  startsAt: string;
  endsAt: string;
  status: "held" | "confirmed" | "declined" | "expired" | "cancelled";
  note: string | null;
  checkInCode: string | null;
  memberName: string;
};
type DayStat = { date: string; occupancy: number };

const REFRESH_EVERY_MS = 30_000;

/** One space's studio: the day's bookings with the requests to answer, how full it has been, and the floor plan. */
export function StudioSpace({ slug, name, access, owner }: { slug: string; name: string; access?: Access; /** Set when an admin looks at someone else's space. */ owner?: { id: string; name: string } }) {
  const t = useTranslations("studio.space");
  const views = (["today", "plan"] as const).filter((k) => may(access, k === "plan" ? "plan.manage" : "bookings.view"));
  const [picked, setTab] = useState<"today" | "plan">("today");
  const tab = views.includes(picked) ? picked : views[0];
  // The guided tour (and a shared link) can open the floor plan with #plan.
  useEffect(() => {
    const sync = () => setTab(location.hash === "#plan" ? "plan" : "today");
    sync();
    addEventListener("hashchange", sync);
    return () => removeEventListener("hashchange", sync);
  }, []);
  return (
    <>
      <PageHeader
        title={name}
        lead={t("lead")}
        back={owner ? { href: `/admin/people/${owner.id}`, label: owner.name } : { href: "/studio", label: t("back"), tour: "studio-back" }}
        actions={
          <>
            <Link className="btn soft" href={`/studio/${slug}/team`}>
              <Icon name="user" />
              {t("team")}
            </Link>
            {may(access, "space.manage") && (
              <Link className="btn soft" href={`/studio/${slug}/setup`}>
                <Icon name="sliders" />
                {t("edit")}
              </Link>
            )}
          </>
        }
      />
      <div className="tabs" role="tablist" data-tour="studio-tabs">
        {views.map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{t(`tabs.${k}`)}</button>
        ))}
      </div>
      {/* Both stay mounted, so unsaved floor edits survive a look at today's bookings. */}
      {views.includes("today") && <div hidden={tab !== "today"}><DayView slug={slug} answers={may(access, "bookings.manage")} numbers={may(access, "reports.view")} /></div>}
      {views.includes("plan") && <div hidden={tab !== "plan"} className="p-owners"><PlanEditor studio={{ slug }} /></div>}
      {views.length === 0 && <p className="none card">{t("noAccess")}</p>}
    </>
  );
}

function BookingRow({ b, tz, locale, busy, onAnswer, showDate }: { b: Row; tz: string; locale: string; busy: boolean; onAnswer?: (id: string, action: "confirm" | "decline") => void; showDate?: boolean }) {
  const t = useTranslations("studio.space");
  const ts = useTranslations("account.bookings");
  const time = `${clockOf(b.startsAt, tz)} – ${clockOf(b.endsAt, tz)}`;
  return (
    <li className="row">
      <div className="when">
        {showDate && <b>{new Intl.DateTimeFormat(locale, { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).format(new Date(b.startsAt))}</b>}
        {showDate ? <span className="num">{time}</span> : <b className="num">{time}</b>}
      </div>
      <div className="what">
        <b>{b.memberName}</b>
        <span>{(locale === "ar" && b.roomNameAr) || b.roomNameEn}{b.seats > 1 ? ` · ${ts("places", { n: b.seats })}` : ""}</span>
        {b.note && <span>“{b.note}”</span>}
        {b.status === "confirmed" && b.checkInCode && <span className="code" data-tour="studio-checkin-code">{ts("code")} <b className="num">{b.checkInCode}</b></span>}
      </div>
      <div className="side">
        {!showDate && <span className={`st ${b.status}`}>{ts(`status.${b.status}`)}</span>}
        {b.status === "held" && onAnswer && (
          <>
            <button className="btn" data-tour="studio-queue-yes" disabled={busy} onClick={() => onAnswer(b.id, "confirm")}>{t("yes")}</button>
            <button className="btn soft" data-tour="studio-queue-no" disabled={busy} onClick={() => onAnswer(b.id, "decline")}>{t("no")}</button>
          </>
        )}
      </div>
    </li>
  );
}

const get = async <T,>(url: string): Promise<{ status: number; body: T | null }> => {
  const res = await fetch(url).catch(() => null);
  return { status: res?.status ?? 0, body: res?.ok ? ((await res.json()) as T) : null };
};

function DayView({ slug, answers, numbers }: { slug: string; answers: boolean; numbers: boolean }) {
  const t = useTranslations("studio.space");
  const locale = useLocale();
  const router = useRouter();
  const base = `/api/v1/studio/spaces/${slug}`;
  const [tz, setTz] = useState("Asia/Beirut");
  const [picked, setPicked] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [queue, setQueue] = useState<Row[]>([]);
  const [days, setDays] = useState<DayStat[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [refresh, setRefresh] = useState(0);
  const latest = useRef(0);

  // "Today" is the space's day, not the day wherever the owner happens to be.
  const today = dayIn(tz, now);
  const date = picked ?? today;

  useEffect(() => {
    let live = true;
    const id = ++latest.current;
    void Promise.all([
      get<{ timezone: string; items: Row[] }>(`${base}/bookings?date=${date}`),
      get<{ items: Row[] }>(`${base}/bookings?from=${today}&to=${addDays(today, 30)}&status=held`),
      numbers ? get<{ timezone: string; days: DayStat[] }>(`${base}/stats?from=${addDays(today, -13)}&to=${addDays(today, 15)}`) : null,
    ]).then(([day, held, stats]) => {
      if (!live || id !== latest.current) return;
      if ([day, held, stats].some((r) => r?.status === 401)) return router.replace(`/sign-in?next=${encodeURIComponent(`/studio/${slug}`)}`);
      if (!day.body) return setError(t("loadFailed"));
      setError("");
      setTz(day.body.timezone);
      setRows(day.body.items.filter((r) => r.status === "held" || r.status === "confirmed"));
      if (held.body) setQueue(held.body.items);
      if (stats?.body) setDays(stats.body.days);
    });
    return () => {
      live = false;
    };
  }, [base, date, today, refresh, slug, router, t, numbers]);

  // The page stays live: it asks again every half minute and the moment the tab comes back into view.
  useEffect(() => {
    const again = () => {
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      setRefresh((n) => n + 1);
    };
    const timer = setInterval(again, REFRESH_EVERY_MS);
    document.addEventListener("visibilitychange", again);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", again);
    };
  }, []);

  const answer = async (id: string, action: "confirm" | "decline") => {
    setBusy(id);
    const res = await fetch(`/api/v1/bookings/${id}/decision`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) }).catch(() => null);
    setBusy(null);
    setError(res?.ok ? "" : res?.status === 409 ? t("answerGone") : t("answerFailed"));
    setRefresh((n) => n + 1); // success or not, show what is true now
  };

  const confirmed = (rows ?? []).filter((r) => r.status === "confirmed");
  const next = date === today ? confirmed.find((r) => new Date(r.startsAt).getTime() > now) : undefined;
  const full = days.find((d) => d.date === date);
  // A quiet place fills only a few percent of its day, so the chart zooms in until its tallest bar can be read.
  const peak = Math.max(0, ...days.map((d) => d.occupancy));
  const top = [0.05, 0.1, 0.25, 0.5].find((x) => peak <= x) ?? 1;
  const tiles: Tile[] = [
    { label: t("tileWaiting"), value: queue.length, hot: queue.length > 0 },
    { label: t("tileConfirmed"), value: confirmed.length },
    { label: t("tilePlaces"), value: confirmed.reduce((n, r) => n + r.seats, 0) },
    ...(numbers ? [{ label: t("tileFull"), value: full ? `${Math.round(full.occupancy * 100)}%` : "–" }] : []),
    { label: t("tileNext"), value: next ? clockOf(next.startsAt, tz) : "–", note: next?.memberName.split(" ")[0] },
  ];
  const row = (b: Row, showDate?: boolean) => <BookingRow key={b.id} b={b} tz={tz} locale={locale} busy={busy === b.id} onAnswer={answers ? answer : undefined} showDate={showDate} />;

  return (
    <>
      {rows ? <Tiles label={t("summary")} tiles={tiles} tour="studio-tiles" /> : <TilesLoading n={numbers ? 5 : 4} />}
      {error && <p className="note bad" role="alert">{error}</p>}
      {queue.length > 0 && (
        <section className="block" aria-label={t("queueTitle")} data-tour="studio-queue">
          <h2 className="hd2">{t("queueTitle")} <i className="count num">{queue.length}</i></h2>
          <ul className="rows">{queue.map((b) => row(b, true))}</ul>
        </section>
      )}
      <Panel
        title={new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`))}
        note={t("dayTitle")}
        action={
          <div className="daynav" data-tour="studio-daynav">
            <button className="btn soft sq" onClick={() => setPicked(addDays(date, -1))} aria-label={t("prev")}><Icon name="left" flip /></button>
            <button className="btn soft" data-tour="studio-today-button" disabled={date === today} onClick={() => setPicked(null)}>{t("today")}</button>
            <button className="btn soft sq" onClick={() => setPicked(addDays(date, 1))} aria-label={t("next")}><Icon name="right" flip /></button>
          </div>
        }
      >
        {!rows && !error && <p className="none">{t("loading")}</p>}
        {rows?.length === 0 && <p className="none">{t("nothing")}</p>}
        <ul className="rows flat" data-tour="studio-day-list">{(rows ?? []).map((b) => row(b))}</ul>
      </Panel>

      {numbers && (
        <Panel title={t("howFull")} note={t("scale", { n: top * 100 })}>
          <div className="bars" role="img" aria-label={t("howFull")} data-tour="studio-howfull">
            {days.map((d) => (
              <div key={d.date} className={`bar ${d.date === today ? "today" : d.date > today ? "ahead" : ""}`} title={`${d.date}: ${Math.round(d.occupancy * 100)}%`}>
                <em className="num">{d.occupancy > 0 ? Math.max(1, Math.round(d.occupancy * 100)) : ""}</em>
                <i style={{ "--v": d.occupancy / top } as React.CSSProperties} />
                <span className="num">{d.date.slice(8)}</span>
              </div>
            ))}
          </div>
          <p className="legend"><span><i style={{ background: "var(--hot)" }} />{t("past")}</span><span><i style={{ background: "color-mix(in srgb, var(--hot) 45%, var(--bg))" }} />{t("ahead")}</span></p>
        </Panel>
      )}
    </>
  );
}
