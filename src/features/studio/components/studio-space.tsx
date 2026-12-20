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
  useEffect(() => {
    const to = shift(iso(new Date()), 1);
    fetch(`/api/v1/studio/spaces/${slug}/stats?from=${shift(to, -14)}&to=${to}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { days: Day[] } | null) => d && setDays(d.days))
      .catch(() => {});
  }, [slug]);

  const answer = async (id: string, action: "confirm" | "decline") => {
    setBusy(id);
    const res = await fetch(`/api/v1/bookings/${id}/decision`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) }).catch(() => null);
    setBusy(null);
    if (!res?.ok) return setError(t("answerFailed"));
    await load(date);
  };

  const clock = (s: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(s));
  const dayLabel = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${date}T12:00:00`));
  const max = Math.max(0.01, ...days.map((d) => d.occupancy));
  const requests = (rows ?? []).filter((r) => r.status === "held");

  return (
    <>
      {requests.length > 0 && <p className="note ask" role="status">{t("waiting", { n: requests.length })}</p>}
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

      <h2 className="lg sub">{t("howFull")}</h2>
      <div className="bars" role="img" aria-label={t("howFull")}>
        {days.map((d) => (
          <div key={d.date} className="bar" title={`${d.date}: ${Math.round(d.occupancy * 100)}%`}>
            <i style={{ height: `${(d.occupancy / max) * 100}%` }} />
            <span className="num">{d.date.slice(8)}</span>
          </div>
        ))}
      </div>
    </>
  );
}
