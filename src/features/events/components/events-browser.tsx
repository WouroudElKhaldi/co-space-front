"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageCover } from "@/components/site/page-cover";
import { Icon } from "@/components/ui/icon";
import { Photo } from "@/components/ui/photo";
import { eventPhoto, SITE_PHOTO } from "@/content/photos";
import { EventDialog } from "./event-dialog";
import { cityOf, dayNumber, dayTitle, monthName, monthShape, monthTitle, shiftMonth, timeOf, titleOf, todayInBeirut, weekday } from "./format";
import { RsvpButton, SeatsLine } from "./rsvp-button";
import { EVENT_KINDS, type EventItem, type EventKind } from "./types";
import { useRsvp } from "./use-rsvp";

const CITIES = ["beirut", "tripoli", "byblos", "batroun"] as const;
const FEW = 3;
const WEEK = [1, 2, 3, 4, 5, 6, 7]; // 2024-01-01 is a Monday, so these are Monday to Sunday

type Calendar = { date: string; count: number }[];
type Page = { items: EventItem[]; dayTotals: Record<string, number>; nextCursor: string | null };

type Props = { featured: EventItem | null; initial: Page; initialCalendar: Calendar; initialMonth: string };

const query = (o: Record<string, string | undefined>) => new URLSearchParams(Object.entries(o).filter((e): e is [string, string] => Boolean(e[1]))).toString();

/** The events page: the next event, a month calendar with a count per day, and the days listed in time order. */
export function EventsBrowser({ featured, initial, initialCalendar, initialMonth }: Props) {
  const t = useTranslations("events");
  const tc = useTranslations("cities");
  const locale = useLocale();

  const [month, setMonth] = useState(initialMonth);
  const [kind, setKind] = useState<EventKind | "">("");
  const [city, setCity] = useState("");
  const [day, setDay] = useState<string | null>(null);
  const [page, setPage] = useState<Page>(initial);
  const [calendar, setCalendar] = useState<Calendar>(initialCalendar);
  const [more, setMore] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hero, setHero] = useState<EventItem | null>(featured);
  const [open, setOpen] = useState<EventItem | null>(null);
  const first = useRef(true);

  const filters = { kind: kind || undefined, city: city || undefined };
  const filterKey = `${month}|${kind}|${city}|${day ?? ""}`;
  const today = todayInBeirut();

  useEffect(() => {
    // The first view came from the server already.
    if (first.current) {
      first.current = false;
      return;
    }
    const shape = monthShape(month);
    const from = day ?? (shape.first < today && today <= shape.last ? today : shape.first);
    const to = day ?? shape.last;
    const control = new AbortController();
    setLoading(true);
    setFailed(false);
    Promise.all([
      fetch(`/api/v1/events?${query({ ...filters, from, to, locale, limit: "50" })}`, { signal: control.signal }).then((r) => (r.ok ? r.json() : Promise.reject(r))),
      day ? null : fetch(`/api/v1/events/calendar?${query({ ...filters, month })}`, { signal: control.signal }).then((r) => (r.ok ? r.json() : Promise.reject(r))),
    ])
      .then(([list, cal]) => {
        setPage(list as Page);
        if (cal) setCalendar((cal as { days: Calendar }).days);
        setMore(new Set());
      })
      .catch((e) => e?.name !== "AbortError" && setFailed(true))
      .finally(() => setLoading(false));
    return () => control.abort();
    // `filters` is rebuilt every render, `filterKey` stands for what is in it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, locale]);

  const loadMore = async () => {
    if (!page.nextCursor) return;
    const shape = monthShape(month);
    const from = day ?? (shape.first < today && today <= shape.last ? today : shape.first);
    const res = await fetch(`/api/v1/events?${query({ ...filters, from, to: day ?? shape.last, locale, limit: "50", cursor: page.nextCursor })}`);
    if (!res.ok) return setFailed(true);
    const next = (await res.json()) as Page;
    setPage((p) => ({ items: [...p.items, ...next.items], dayTotals: { ...p.dayTotals, ...next.dayTotals }, nextCursor: next.nextCursor }));
  };

  const changed = useCallback((e: EventItem) => {
    const swap = (x: EventItem) => (x.id === e.id ? { ...x, ...e, day: x.day } : x);
    setPage((p) => ({ ...p, items: p.items.map(swap) }));
    setHero((h) => (h ? swap(h) : h));
    setOpen((o) => (o && o.id === e.id ? swap(o) : o));
  }, []);
  const rsvp = useRsvp(changed);

  // Opening an event also asks the server whether this visitor already has a place.
  const show = (e: EventItem) => {
    rsvp.clear();
    setOpen(e);
    fetch(`/api/v1/events/${e.id}?locale=${locale}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((fresh: EventItem | null) => fresh && changed(fresh))
      .catch(() => {});
  };

  const shape = monthShape(month);
  const counts = new Map(calendar.map((c) => [c.date, c.count]));
  const groups = new Map<string, EventItem[]>();
  for (const e of page.items) groups.set(e.day!, [...(groups.get(e.day!) ?? []), e]);

  const pick = (d: string | null) => {
    setDay(d);
  };

  return (
    <>
      <PageCover photo={hero ? eventPhoto(hero) : SITE_PHOTO.eventsHall} title={t("title")} lead={t("lead")}>
        {(["", ...EVENT_KINDS] as const).map((k) => (
          <button
            key={k}
            aria-pressed={k === kind}
            onClick={() => {
              setKind(k);
              pick(null);
              document.getElementById("agenda")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
            }}
          >
            {k ? t(`kinds.${k}`) : t("all")}
          </button>
        ))}
      </PageCover>
      {hero && (
        <section className="hero">
          <p className="date">
            <b className="num">{dayNumber(hero.startsAt)}</b>
            {monthName(hero.startsAt, locale)}
          </p>
          <div>
            <h2 className="md">{titleOf(hero, locale)}</h2>
            <p>
              {weekday(hero.startsAt, locale)}, <span className="num">{timeOf(hero.startsAt, locale)} – {timeOf(hero.endsAt, locale)}</span> · {hero.spaceName}, {cityOf(hero, locale)}
            </p>
          </div>
          <SeatsLine event={hero} />
          <div className="ft">
            <button className="lk" onClick={() => show(hero)}>
              {t("details")}
            </button>
            <RsvpButton event={hero} busy={rsvp.busy === hero.id} onToggle={rsvp.toggle} />
          </div>
        </section>
      )}

      <section className="ag" id="agenda">
        <div className="pick">
          <div>
            <div className="mh">
              <h2>{monthTitle(month, locale)}</h2>
              <span>
                <button onClick={() => (setMonth(shiftMonth(month, -1)), pick(null))} disabled={month <= initialMonth} aria-label={t("prevMonth")}>
                  <Icon name="left" flip />
                </button>{" "}
                <button onClick={() => (setMonth(shiftMonth(month, 1)), pick(null))} disabled={month >= shiftMonth(initialMonth, 11)} aria-label={t("nextMonth")}>
                  <Icon name="right" flip />
                </button>
              </span>
            </div>
            <div className="mo" style={{ marginTop: "1rem" }}>
              {WEEK.map((n) => (
                <b key={n}>{new Intl.DateTimeFormat(locale === "ar" ? "ar-LB" : "en-GB", { weekday: locale === "ar" ? "narrow" : "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, n)))}</b>
              ))}
              {Array.from({ length: shape.offset }, (_, i) => (
                <i key={`o${i}`} />
              ))}
              {Array.from({ length: shape.length }, (_, i) => {
                const date = `${month}-${String(i + 1).padStart(2, "0")}`;
                const n = counts.get(date) ?? 0;
                return n ? (
                  <button key={date} aria-pressed={day === date} aria-label={`${i + 1}, ${t("events", { count: n })}`} onClick={() => pick(day === date ? null : date)}>
                    {i + 1}
                    <small className="num">{n}</small>
                  </button>
                ) : (
                  <span key={date}>{i + 1}</span>
                );
              })}
            </div>
            <p style={{ color: "var(--muted)", fontSize: ".92rem", marginTop: ".8rem" }}>{t("calendarHint")}</p>
          </div>
          <div className="chips">
            {(["", ...EVENT_KINDS] as const).map((k) => (
              <button key={k} aria-pressed={k === kind} onClick={() => (setKind(k), pick(null))}>
                {k ? t(`kinds.${k}`) : t("all")}
              </button>
            ))}
          </div>
          <select aria-label={t("city")} value={city} onChange={(e) => (setCity(e.target.value), pick(null))} id="ct">
            <option value="">{tc("all")}</option>
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {tc(c)}
              </option>
            ))}
          </select>
        </div>

        <div aria-live="polite" aria-busy={loading} style={{ opacity: loading ? 0.55 : 1, transition: "opacity .2s" }}>
          {day && (
            <button className="mr" style={{ margin: "0 0 1rem" }} onClick={() => pick(null)}>
              {t("everyDay")}
            </button>
          )}
          {[...groups].map(([d, list]) => {
            const total = page.dayTotals[d] ?? list.length;
            const expanded = Boolean(day) || more.has(d);
            const shown = expanded ? list : list.slice(0, FEW);
            const hidden = total - shown.length;
            return (
              <section className="dy" key={d}>
                <h3>
                  <b className="num">{Number(d.slice(8))}</b>
                  {dayTitle(d, locale)}
                  <small>{t("events", { count: total })}</small>
                </h3>
                <div>
                  {shown.map((e) => (
                    <article className="row" key={e.id}>
                      <time dateTime={e.startsAt}>
                        <span className="num">{timeOf(e.startsAt, locale)}</span>
                        <small className="num">{timeOf(e.endsAt, locale)}</small>
                      </time>
                      <div className="th" style={{ position: "relative" }}>
                        <Photo src={eventPhoto(e)} sizes="16rem" />
                      </div>
                      <div>
                        <h4>
                          <button onClick={() => show(e)}>{titleOf(e, locale)}</button>
                        </h4>
                        <p>
                          {e.spaceName}, {cityOf(e, locale)}
                          <br />
                          {[e.kind && t(`kinds.${e.kind}`), e.hostName && t("with", { name: e.hostName })].filter(Boolean).join(", ")}
                        </p>
                      </div>
                      <div className="go">
                        <RsvpButton event={e} busy={rsvp.busy === e.id} onToggle={rsvp.toggle} />
                        <span>{e.myRsvp === "going" ? t("seeYou") : e.seatsLeft === 0 ? t("full") : t("left", { count: e.seatsLeft })}</span>
                      </div>
                    </article>
                  ))}
                  {hidden > 0 && shown.length < list.length && (
                    <button className="mr" onClick={() => setMore(new Set(more).add(d))}>
                      {t("showMore", { count: hidden })}
                    </button>
                  )}
                </div>
              </section>
            );
          })}
          {groups.size === 0 && !loading && <p className="lead">{failed ? t("errors.failed") : t("nothing")}</p>}
          {page.nextCursor && (
            <button className="mr" onClick={loadMore}>
              {t("loadMore")}
            </button>
          )}
        </div>
      </section>

      <EventDialog event={open} busy={rsvp.busy === open?.id} problem={rsvp.problem} onToggle={rsvp.toggle} onClose={() => setOpen(null)} />
    </>
  );
}
