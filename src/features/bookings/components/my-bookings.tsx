"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";

type Booking = {
  id: string;
  seats: number;
  startsAt: string;
  endsAt: string;
  status: "held" | "confirmed" | "declined" | "expired" | "cancelled";
  priceCents: number;
  currency: string;
  checkInCode: string | null;
  spaceSlug: string;
  spaceNameEn: string;
  spaceNameAr: string | null;
  timezone: string;
  roomNameEn: string;
  roomNameAr: string | null;
  reviewed: boolean;
};

const money = (cents: number, currency: string) => new Intl.NumberFormat("en-US", { style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

/** The signed-in member's bookings: coming up, past, and what to do with each. */
export function MyBookings() {
  const t = useTranslations("account.bookings");
  const locale = useLocale();
  const router = useRouter();
  const [items, setItems] = useState<Booking[] | null>(null);
  const [more, setMore] = useState<string | null>(null);
  const [tab, setTab] = useState<"next" | "past">("next");
  const [busy, setBusy] = useState<string | null>(null);
  const [review, setReview] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [now] = useState(() => Date.now());

  type Page = { items: Booking[]; nextCursor: string | null };
  const fetchPage = useCallback(
    async (cursor?: string): Promise<Page | "auth" | null> => {
      const res = await fetch(`/api/v1/bookings?limit=30${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`).catch(() => null);
      if (res?.status === 401) return "auth";
      return res?.ok ? ((await res.json()) as Page) : null;
    },
    [],
  );
  const show = useCallback(
    (page: Page | "auth" | null, add: boolean) => {
      if (page === "auth") return router.replace("/sign-in?next=/bookings");
      if (!page) return setError(t("loadFailed"));
      setItems((old) => (add ? [...(old ?? []), ...page.items] : page.items));
      setMore(page.nextCursor);
    },
    [router, t],
  );
  useEffect(() => {
    let live = true;
    void fetchPage().then((page) => live && show(page, false));
    return () => {
      live = false;
    };
  }, [fetchPage, show]);

  const cancel = async (id: string) => {
    setBusy(id);
    setError("");
    const res = await fetch(`/api/v1/bookings/${id}/cancel`, { method: "POST" }).catch(() => null);
    setBusy(null);
    if (!res?.ok) return setError(res?.status === 409 ? t("cannotCancel") : t("cancelFailed"));
    setItems((all) => all?.map((b) => (b.id === id ? { ...b, status: "cancelled" } : b)) ?? null);
  };

  const upcoming = (b: Booking) => new Date(b.endsAt).getTime() > now && (b.status === "held" || b.status === "confirmed");
  const shown = (items ?? []).filter((b) => (tab === "next" ? upcoming(b) : !upcoming(b)));
  if (tab === "next") shown.sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  const when = (b: Booking) => {
    const tz = b.timezone;
    const day = new Intl.DateTimeFormat(locale, { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).format(new Date(b.startsAt));
    const clock = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
    return { day, time: `${clock(b.startsAt)} – ${clock(b.endsAt)}` };
  };

  return (
    <>
      <div className="chips">
        {(["next", "past"] as const).map((k) => (
          <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>
            {t(`tabs.${k}`)}
          </button>
        ))}
      </div>
      {error && <p className="note bad" role="alert">{error}</p>}
      {items === null && !error && <p className="note">{t("loading")}</p>}
      {items && shown.length === 0 && (
        <div className="empty">
          <p>{t(tab === "next" ? "emptyNext" : "emptyPast")}</p>
          {tab === "next" && <Link className="btn" href="/spaces">{t("browse")}</Link>}
        </div>
      )}
      <ul className="rows">
        {shown.map((b) => {
          const w = when(b);
          const name = (locale === "ar" && b.spaceNameAr) || b.spaceNameEn;
          const room = (locale === "ar" && b.roomNameAr) || b.roomNameEn;
          const canCancel = upcoming(b) && new Date(b.startsAt).getTime() > now;
          const canReview = b.status === "confirmed" && !b.reviewed && new Date(b.endsAt).getTime() < now;
          return (
            <li key={b.id} className="row">
              <div className="when">
                <b>{w.day}</b>
                <span className="num">{w.time}</span>
              </div>
              <div className="what">
                <Link href={`/spaces/${b.spaceSlug}`}>{name}</Link>
                <span>
                  {room}
                  {b.seats > 1 ? ` · ${t("places", { n: b.seats })}` : ""} · <span className="num">{money(b.priceCents, b.currency)}</span>
                </span>
                {b.status === "confirmed" && b.checkInCode && upcoming(b) && (
                  <span className="code">{t("code")} <b className="num">{b.checkInCode}</b></span>
                )}
              </div>
              <div className="side">
                <span className={`st ${b.status}`}>{t(`status.${b.status}`)}</span>
                {canCancel && (
                  <button className="btn soft" disabled={busy === b.id} onClick={() => void cancel(b.id)}>
                    {t("cancel")}
                  </button>
                )}
                {canReview && (
                  <button className="btn" onClick={() => setReview(review === b.id ? null : b.id)}>
                    {t("review")}
                  </button>
                )}
              </div>
              {review === b.id && (
                <ReviewForm
                  id={b.id}
                  onDone={() => {
                    setReview(null);
                    setItems((all) => all?.map((x) => (x.id === b.id ? { ...x, reviewed: true } : x)) ?? null);
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
      {more && (
        <button className="btn soft more" onClick={() => void fetchPage(more).then((page) => show(page, true))}>
          {t("more")}
        </button>
      )}
    </>
  );
}

function ReviewForm({ id, onDone }: { id: string; onDone: () => void }) {
  const t = useTranslations("account.bookings.reviewForm");
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "error">("idle");

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rating) return setState("error");
    setState("sending");
    const res = await fetch(`/api/v1/bookings/${id}/review`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rating, body: body.trim() || undefined }),
    }).catch(() => null);
    if (res?.ok || res?.status === 409) return onDone();
    setState("error");
  };

  return (
    <form className="rv" onSubmit={send}>
      <fieldset>
        <legend>{t("rating")}</legend>
        <div className="chips">
          {[1, 2, 3, 4, 5].map((n) => (
            <button type="button" key={n} aria-pressed={rating === n} onClick={() => setRating(n)} aria-label={t("stars", { n })}>
              {n}
            </button>
          ))}
        </div>
      </fieldset>
      <label>
        {t("body")}
        <textarea rows={3} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      {state === "error" && <p className="note bad" role="alert">{rating ? t("failed") : t("pickRating")}</p>}
      <button className="btn" disabled={state === "sending"}>{t("send")}</button>
    </form>
  );
}
