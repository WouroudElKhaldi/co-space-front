"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { clockOf } from "@/components/ui/clock";
import { addDays, dayIn } from "@/components/ui/day";
import { PlanEditor } from "@/features/owners/components/plan-editor";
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
export function StudioSpace({ slug, name }: { slug: string; name: string }) {
  const t = useTranslations("studio.space");
  const [tab, setTab] = useState<"today" | "plan">("today");
  // The guided tour (and a shared link) can open the floor plan with #plan.
  useEffect(() => {
    const sync = () => setTab(location.hash === "#plan" ? "plan" : "today");
    sync();
    addEventListener("hashchange", sync);
    return () => removeEventListener("hashchange", sync);
  }, []);
  return (
    <>
      <p className="crumb" data-tour="studio-back"><Link href="/studio">← {t("back")}</Link></p>
      <h1 className="xl">{name}</h1>
      <div className="chips" role="tablist" data-tour="studio-tabs">
        {(["today", "plan"] as const).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{t(`tabs.${k}`)}</button>
        ))}
      </div>
      {/* Both stay mounted, so unsaved floor edits survive a look at today's bookings. */}
      <div hidden={tab !== "today"}><DayView slug={slug} /></div>
      <div hidden={tab !== "plan"} className="p-owners"><PlanEditor studio={{ slug }} /></div>
    </>
  );
}

function BookingRow({ b, tz, locale, busy, onAnswer, showDate }: { b: Row; tz: string; locale: string; busy: boolean; onAnswer: (id: string, action: "confirm" | "decline") => void; showDate?: boolean }) {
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
        {b.status === "held" && (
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

function DayView({ slug }: { slug: string }) {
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
      get<{ timezone: string; days: DayStat[] }>(`${base}/stats?from=${addDays(today, -13)}&to=${addDays(today, 15)}`),
    ]).then(([day, held, stats]) => {
      if (!live || id !== latest.current) return;
      if ([day, held, stats].some((r) => r.status === 401)) return router.replace(`/sign-in?next=${encodeURIComponent(`/studio/${slug}`)}`);
      if (!day.body) return setError(t("loadFailed"));
      setError("");
      setTz(day.body.timezone);
      setRows(day.body.items.filter((r) => r.status === "held" || r.status === "confirmed"));
      if (held.body) setQueue(held.body.items);
      if (stats.body) setDays(stats.body.days);
    });
    return () => {
      live = false;
    };
  }, [base, date, today, refresh, slug, router, t]);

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
  const tiles: { k: string; v: string; hot?: boolean; sub?: string }[] = [
    { k: "tileWaiting", v: String(queue.length), hot: queue.length > 0 },
    { k: "tileConfirmed", v: String(confirmed.length) },
    { k: "tilePlaces", v: String(confirmed.reduce((n, r) => n + r.seats, 0)) },
    { k: "tileFull", v: full ? `${Math.round(full.occupancy * 100)}%` : "–" },
    { k: "tileNext", v: next ? clockOf(next.startsAt, tz) : "–", sub: next?.memberName.split(" ")[0] },
  ];
  const row = (b: Row, showDate?: boolean) => <BookingRow key={b.id} b={b} tz={tz} locale={locale} busy={busy === b.id} onAnswer={answer} showDate={showDate} />;

  return (
    <>
      <ul className="tiles" aria-label={t("summary")} data-tour="studio-tiles">
        {tiles.map((x) => (
          <li key={x.k} className={x.hot ? "hot" : ""}>
            <b className="num">{x.v}</b>
            <span>{t(x.k)}{x.sub ? ` · ${x.sub}` : ""}</span>
          </li>
        ))}
      </ul>
      {queue.length > 0 && (
        <section className="queue" aria-label={t("queueTitle")} data-tour="studio-queue">
          <h2 className="md">{t("queueTitle")}</h2>
          <ul className="rows">{queue.map((b) => row(b, true))}</ul>
        </section>
      )}
      <div className="daynav" data-tour="studio-daynav">
        <button className="btn soft" onClick={() => setPicked(addDays(date, -1))} aria-label={t("prev")}>‹</button>
        <b>{new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`))}</b>
        <button className="btn soft" onClick={() => setPicked(addDays(date, 1))} aria-label={t("next")}>›</button>
        <button className="btn soft" data-tour="studio-today-button" onClick={() => setPicked(null)}>{t("today")}</button>
      </div>
      {error && <p className="note bad" role="alert">{error}</p>}
      {rows?.length === 0 && <div className="empty"><p>{t("nothing")}</p></div>}
      <ul className="rows" data-tour="studio-day-list">{(rows ?? []).map((b) => row(b))}</ul>

      <h2 className="md sub">{t("howFull")}</h2>
      <div className="bars" role="img" aria-label={t("howFull")} data-tour="studio-howfull">
        {days.map((d) => (
          <div key={d.date} className={`bar ${d.date === today ? "today" : d.date > today ? "ahead" : ""}`} title={`${d.date}: ${Math.round(d.occupancy * 100)}%`}>
            <em className="num">{d.occupancy > 0 ? Math.round(d.occupancy * 100) : ""}</em>
            <i style={{ height: `${d.occupancy * 100}%` }} />
            <span className="num">{d.date.slice(8)}</span>
          </div>
        ))}
      </div>
      <p className="legend"><span><i style={{ background: "var(--hot)" }} />{t("past")}</span><span><i style={{ background: "color-mix(in srgb, var(--hot) 45%, var(--bg))" }} />{t("ahead")}</span><span>{t("scale")}</span></p>
    </>
  );
}
