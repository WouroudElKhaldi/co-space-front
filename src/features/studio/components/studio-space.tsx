"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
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
  priceCents: number;
  currency: string;
  note: string | null;
  checkInCode: string | null;
  holdExpiresAt: string | null;
  memberName: string;
  memberEmail: string;
};
type Day = { date: string; bookedHours: number; capacityHours: number; occupancy: number };

const iso = (d: Date) => new Intl.DateTimeFormat("en-CA").format(d);
const shift = (date: string, n: number) => iso(new Date(Date.parse(`${date}T12:00:00`) + n * 86_400_000));

/** One space's studio: the day's bookings with the requests to answer, how full it has been, and the floor plan. */
export function StudioSpace({ slug, name }: { slug: string; name: string }) {
  const t = useTranslations("studio.space");
  const [tab, setTab] = useState<"today" | "plan">("today");
  return (
    <>
      <p className="crumb"><Link href="/studio">← {t("back")}</Link></p>
      <h1 className="xl">{name}</h1>
      <div className="chips">
        {(["today", "plan"] as const).map((k) => (
          <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{t(`tabs.${k}`)}</button>
        ))}
      </div>
      {tab === "today" ? <Day slug={slug} /> : <div className="p-owners"><PlanEditor studio={{ slug }} /></div>}
    </>
  );
}

function Day({ slug }: { slug: string }) {
  const t = useTranslations("studio.space");
  const ts = useTranslations("account.bookings");
  const locale = useLocale();
  const router = useRouter();
  const [date, setDate] = useState(() => iso(new Date()));
  const [rows, setRows] = useState<Row[] | null>(null);
  const [tz, setTz] = useState("Asia/Beirut");
  const [days, setDays] = useState<Day[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [pulse, setPulse] = useState(() => Date.now());
  const [queue, setQueue] = useState<Row[]>([]);

  const load = useCallback(
    (d: string) =>
      fetch(`/api/v1/studio/spaces/${slug}/bookings?date=${d}&status=held`)
        .then(async (r) => ({ r, held: r.ok ? ((await r.json()) as { timezone: string; items: Row[] }) : null }))
        .then(async ({ r, held }) => {
          if (r.status === 401) return router.replace(`/sign-in?next=/studio/${slug}`);
          if (!held) return setError(t("loadFailed"));
          const ok = await fetch(`/api/v1/studio/spaces/${slug}/bookings?date=${d}&status=confirmed`).then((x) => (x.ok ? x.json() : { items: [] })) as { items: Row[] };
          setTz(held.timezone);
          setRows([...held.items, ...ok.items].sort((a, b) => a.startsAt.localeCompare(b.startsAt)));
          setError("");
        })
        .catch(() => setError(t("loadFailed"))),
    [slug, router, t],
  );
  useEffect(() => {
    let live = true;
    void load(date).then(() => live);
    return () => {
      live = false;
    };
  }, [load, date]);
  const loadStats = useCallback(() => {
    const today = iso(new Date());
    return fetch(`/api/v1/studio/spaces/${slug}/stats?from=${shift(today, -13)}&to=${shift(today, 15)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { days: Day[] } | null) => d && setDays(d.days))
      .catch(() => {});
  }, [slug]);
  const loadQueue = useCallback(() => {
    const today = iso(new Date());
    return fetch(`/api/v1/studio/spaces/${slug}/bookings?from=${today}&to=${shift(today, 30)}&status=held`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items: Row[] } | null) => d && setQueue(d.items))
      .catch(() => {});
  }, [slug]);
  useEffect(() => {
    void loadStats();
    void loadQueue();
  }, [loadStats, loadQueue]);
  // The page stays live: new requests and arrivals appear on their own while it is open.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      void load(date);
      void loadStats();
      void loadQueue();
      setPulse(Date.now());
    };
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, [load, loadStats, loadQueue, date]);

  const answer = async (id: string, action: "confirm" | "decline") => {
    setBusy(id);
    const res = await fetch(`/api/v1/bookings/${id}/decision`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) }).catch(() => null);
    setBusy(null);
    if (!res?.ok) return setError(t("answerFailed"));
    await Promise.all([load(date), loadQueue()]);
  };

  const clock = (s: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(s));
  const dayLabel = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${date}T12:00:00`));
  const max = Math.max(0.01, ...days.map((d) => d.occupancy));
  const requests = (rows ?? []).filter((r) => r.status === "held");
  const confirmed = (rows ?? []).filter((r) => r.status === "confirmed");
  const next = confirmed.find((r) => new Date(r.startsAt).getTime() > pulse && date === iso(new Date(pulse)));
  const full = days.find((d) => d.date === date);
  const tiles: { k: string; v: string; hot?: boolean; sub?: string }[] = [
    { k: "tileWaiting", v: String(queue.length), hot: queue.length > 0 },
    { k: "tileConfirmed", v: String(confirmed.length) },
    { k: "tilePlaces", v: String(confirmed.reduce((n, r) => n + r.seats, 0)) },
    { k: "tileFull", v: full ? `${Math.round(full.occupancy * 100)}%` : "–" },
    { k: "tileNext", v: next ? clock(next.startsAt) : "–", sub: next?.memberName.split(" ")[0] },
  ];

  return (
    <>
      <ul className="tiles" aria-label={t("summary")}>
        {tiles.map((x) => (
          <li key={x.k} className={x.hot ? "hot" : ""}>
            <b className="num">{x.v}</b>
            <span>{t(x.k)}{x.sub ? ` · ${x.sub}` : ""}</span>
          </li>
        ))}
      </ul>
      {queue.length > 0 && (
        <section className="queue" aria-label={t("queueTitle")}>
          <h2 className="md">{t("queueTitle")}</h2>
          <ul className="rows">
            {queue.map((b) => (
              <li key={b.id} className="row">
                <div className="when">
                  <b>{new Intl.DateTimeFormat(locale, { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).format(new Date(b.startsAt))}</b>
                  <span className="num">{clock(b.startsAt)} – {clock(b.endsAt)}</span>
                </div>
                <div className="what">
                  <b>{b.memberName}</b>
                  <span>{(locale === "ar" && b.roomNameAr) || b.roomNameEn}{b.seats > 1 ? ` · ${ts("places", { n: b.seats })}` : ""}</span>
                  {b.note && <span>“{b.note}”</span>}
                </div>
                <div className="side">
                  <button className="btn" disabled={busy === b.id} onClick={() => void answer(b.id, "confirm")}>{t("yes")}</button>
                  <button className="btn soft" disabled={busy === b.id} onClick={() => void answer(b.id, "decline")}>{t("no")}</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="daynav">
        <button className="btn soft" onClick={() => setDate(shift(date, -1))} aria-label={t("prev")}>‹</button>
        <b>{dayLabel}</b>
        <button className="btn soft" onClick={() => setDate(shift(date, 1))} aria-label={t("next")}>›</button>
        <button className="btn soft" onClick={() => setDate(iso(new Date()))}>{t("today")}</button>
      </div>
      {error && <p className="note bad" role="alert">{error}</p>}
      {rows && rows.length === 0 && <div className="empty"><p>{t("nothing")}</p></div>}
      <ul className="rows">
        {(rows ?? []).map((b) => (
          <li key={b.id} className="row">
            <div className="when"><b className="num">{clock(b.startsAt)} – {clock(b.endsAt)}</b></div>
            <div className="what">
              <b>{b.memberName}</b>
              <span>{(locale === "ar" && b.roomNameAr) || b.roomNameEn}{b.seats > 1 ? ` · ${ts("places", { n: b.seats })}` : ""}</span>
              {b.note && <span>“{b.note}”</span>}
              {b.status === "confirmed" && b.checkInCode && <span className="code">{ts("code")} <b className="num">{b.checkInCode}</b></span>}
            </div>
            <div className="side">
              <span className={`st ${b.status}`}>{ts(`status.${b.status}`)}</span>
              {b.status === "held" && (
                <>
                  <button className="btn" disabled={busy === b.id} onClick={() => void answer(b.id, "confirm")}>{t("yes")}</button>
                  <button className="btn soft" disabled={busy === b.id} onClick={() => void answer(b.id, "decline")}>{t("no")}</button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>

      <h2 className="md sub">{t("howFull")}</h2>
      <div className="bars" role="img" aria-label={t("howFull")}>
        {days.map((d) => (
          <div key={d.date} className={`bar ${d.date === iso(new Date(pulse)) ? "today" : d.date > iso(new Date(pulse)) ? "ahead" : ""}`} title={`${d.date}: ${Math.round(d.occupancy * 100)}%`}>
            <em className="num">{d.occupancy > 0 ? `${Math.round(d.occupancy * 100)}` : ""}</em>
            <i style={{ height: `${(d.occupancy / max) * 100}%` }} />
            <span className="num">{d.date.slice(8)}</span>
          </div>
        ))}
      </div>
      <p className="legend"><span><i style={{ background: "var(--hot)" }} />{t("past")}</span><span><i style={{ background: "color-mix(in srgb, var(--hot) 45%, var(--bg))" }} />{t("ahead")}</span></p>
    </>
  );
}
