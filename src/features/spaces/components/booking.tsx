"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { FloorPlan } from "@/components/floor-plan/floor-plan";
import { toPlanFloor } from "@/components/floor-plan/from-space";
import { KIND_INFO, kindFromDb, type RoomKind } from "@/components/floor-plan/room-kinds";
import type { SeatState } from "@/components/floor-plan/types";
import { Icon } from "@/components/ui/icon";
import { Photo } from "@/components/ui/photo";
import { ROOM_PHOTO } from "@/content/photos";
import { ModeSwitch } from "@/features/account/components/mode-switch";
import { useMe } from "@/features/account/components/use-me";
import { usePathname, useRouter } from "@/i18n/navigation";
import { useSession } from "@/lib/auth-client";
import type { DetailRoom, SpaceDetail } from "./detail-types";
import { addDays, hh, hoursOn, nextHour, today as todayIn, zonedIso } from "./time";
import { money } from "./types";
import { useAvailability } from "./use-availability";

const LENGTHS = [1, 2, 4, 8];
const DAYS_AHEAD = 7;

type Quote = { bookable: boolean; issue: { rule: string; message: string } | null; priceCents: number | null; currency: string };
type Booked = { id: string; status: "confirmed" | "held"; priceCents?: number; checkInCode?: string | null };

type Props = { space: SpaceDetail; onGallery: (roomId: string) => void };

const roomName = (r: DetailRoom, locale: string) => (locale === "ar" && r.nameAr) || r.nameEn;

/** Pick a day and hours, see the real floor plan with what is free, choose a room and seats, and book. */
export function Booking({ space, onGallery }: Props) {
  const t = useTranslations("space");
  const tp = useTranslations("plan");
  const locale = useLocale();
  const router = useRouter();
  const path = usePathname();
  const tz = space.timezone;
  const { data: session } = useSession();
  const m = useTranslations("mode");
  // Someone who is hosting switches back before they can book.
  const hosting = useMe(Boolean(session?.user))?.mode === "hosting";

  const days = useMemo(() => {
    const start = todayIn(tz);
    return Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(start, i)).filter((d) => hoursOn(d, space.openingHours));
  }, [tz, space.openingHours]);

  const [date, setDate] = useState(days[0] ?? todayIn(tz));
  const [len, setLen] = useState(2);
  const [from, setFrom] = useState(10);
  const [floorIx, setFloorIx] = useState(0);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [seatIds, setSeatIds] = useState<string[]>([]);
  const [places, setPlaces] = useState(1);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [booked, setBooked] = useState<Booked | null>(null);
  // Changes after each booking, so the plan asks again what is free.
  const [refresh, setRefresh] = useState(0);

  const hours = hoursOn(date, space.openingHours);
  const floor = space.floors[floorIx]!;
  const room = floor.rooms.find((r) => r.id === roomId) ?? null;
  const kind: RoomKind | null = room ? kindFromDb(room.type) : null;
  const style = room && kind ? (room.bookingUnit === "whole" ? "whole" : KIND_INFO[kind].unit === "spot" ? "spot" : "seat") : null;

  // The first hour allowed: opening time, or the next full hour when the day is today.
  const nowHour = date === todayIn(tz) ? nextHour(tz) : 0;
  const minStart = Math.max(hours?.opens ?? 8, nowHour);
  const maxStart = Math.max(minStart, (hours?.closes ?? 20) - len);
  const start = Math.min(Math.max(from, minStart), maxStart);
  const fits = Boolean(hours) && start + len <= (hours?.closes ?? 0) + 0.001;

  const startsAt = hours && fits ? zonedIso(date, start, tz) : null;
  const endsAt = hours && fits ? zonedIso(date, start + len, tz) : null;
  const avail = useAvailability(space.slug, floor.rooms, startsAt, endsAt, refresh);

  const freeIn = (r: DetailRoom) => {
    const a = avail.rooms[r.id];
    if (!a || !a.bookable) return 0;
    if (r.bookingUnit === "whole") return a.wholeFree ? r.capacity : 0;
    return a.free?.filter(Boolean).length ?? 0;
  };
  const loaded = (r: DetailRoom) => Boolean(avail.rooms[r.id]);

  const seatCount = style === "seat" ? seatIds.length : style === "spot" ? places : 1;
  const ready = Boolean(room) && Boolean(startsAt) && (style !== "seat" || seatIds.length > 0) && (style !== "spot" || places > 0);

  // Price and rules for what is chosen now, straight from the same code that books it.
  useEffect(() => {
    if (!room || !startsAt || !endsAt || !ready) return;
    const control = new AbortController();
    const q = new URLSearchParams({ spaceSlug: space.slug, roomId: room.id, startsAt, endsAt, seats: String(seatCount), unit: "hour" });
    if (style === "seat") q.set("resourceIds", seatIds.join(","));
    fetch(`/api/v1/bookings/quote?${q}`, { signal: control.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setQuote(d as Quote | null))
      .catch(() => {});
    return () => control.abort();
  }, [room, startsAt, endsAt, ready, seatCount, seatIds, style, space.slug]);

  const choose = (r: DetailRoom, seat?: string) => {
    setBooked(null);
    setProblem(null);
    setQuote(null);
    setRoomId(r.id);
    setPlaces(1);
    const a = avail.rooms[r.id];
    const firstFree = a?.free ? a.free.findIndex(Boolean) : -1;
    const pick = seat ?? (kindFromDb(r.type) && r.bookingUnit === "seat" && KIND_INFO[kindFromDb(r.type)].unit === "seat" && firstFree >= 0 ? r.resources[firstFree]?.id : undefined);
    setSeatIds(pick ? [pick] : []);
  };
  const leave = () => {
    setRoomId(null);
    setSeatIds([]);
    setQuote(null);
  };
  const changeFloor = (i: number) => {
    setFloorIx(i);
    leave();
  };

  // Seats a room shows on the plan: taken, free, or yours.
  const view = useMemo(() => {
    const seats: Record<string, SeatState[]> = {};
    const counts: Record<string, string> = {};
    const full = new Set<string>();
    for (const r of floor.rooms) {
      const a = avail.rooms[r.id];
      if (!a) continue;
      const free = freeIn(r);
      if (!free) full.add(r.id);
      counts[r.id] = r.bookingUnit === "whole" ? (free ? "" : tp("taken")) : free ? t("freeCount", { count: free }) : tp("taken");
      if (r.bookingUnit === "seat" && a.free) {
        let given = 0;
        const spot = KIND_INFO[kindFromDb(r.type)].unit === "spot";
        seats[r.id] = r.resources.map((s, i) => {
          if (!a.free![i]) return "taken";
          if (r.id !== roomId) return "free";
          if (spot) return given++ < places ? "mine" : "free";
          return seatIds.includes(s.id) ? "mine" : "free";
        });
      }
    }
    return { seats, counts, full };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [floor, avail.rooms, roomId, seatIds, places, locale]);

  const planFloor = useMemo(() => toPlanFloor(floor as never, locale), [floor, locale]);

  const onSeat = (id: string, i: number, state: SeatState) => {
    const r = floor.rooms.find((x) => x.id === id);
    if (!r || state === "taken") return;
    const seat = r.resources[i]?.id;
    if (!seat) return;
    if (roomId !== id) return choose(r, seat);
    if (KIND_INFO[kindFromDb(r.type)].unit === "seat") setSeatIds((s) => (s.includes(seat) ? s.filter((x) => x !== seat) : [...s, seat]));
  };

  const book = async () => {
    if (!room || !startsAt || !endsAt) return;
    setSending(true);
    setProblem(null);
    try {
      const res = await fetch("/api/v1/bookings", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({ spaceSlug: space.slug, roomId: room.id, startsAt, endsAt, seats: seatCount, unit: "hour", ...(style === "seat" ? { resourceIds: seatIds } : {}) }),
      });
      if (res.status === 401) return router.push(`/sign-in?next=${encodeURIComponent(path)}`);
      if (res.ok) {
        setRefresh((n) => n + 1);
        return setBooked((await res.json()) as Booked);
      }
      if (res.status === 409) setRefresh((n) => n + 1);
      setProblem(res.status === 409 ? "taken" : res.status === 403 ? "mode" : "failed");
    } catch {
      setProblem("failed");
    } finally {
      setSending(false);
    }
  };

  const total = quote ? (quote.priceCents != null ? money(quote.priceCents, quote.currency, locale) : "") : "";
  const ask = (room?.bookingMode ?? space.bookingMode) === "request";
  const canBook = ready && quote?.bookable === true && !sending;

  const when = new Intl.DateTimeFormat(locale === "ar" ? "ar-LB-u-nu-latn" : "en-GB", { timeZone: "UTC", weekday: "short" });

  return (
    <section className="sec bk" id="book">
      <div className="split">
        <h2 className="lg">{t("pick.title")}</h2>
        <p className="lead" style={{ maxWidth: "24em" }}>
          {t("pick.lead")}
        </p>
      </div>

      <div className="when">
        <div className="seg">
          {days.map((d) => (
            <button key={d} aria-pressed={d === date} onClick={() => (setDate(d), leave(), setBooked(null))}>
              <small>{when.format(new Date(`${d}T12:00:00Z`))}</small>
              {Number(d.slice(8))}
            </button>
          ))}
        </div>
        <div className="sl">
          <output className="num">
            {hh(start)} – {hh(start + len)}
          </output>
          <input type="range" min={minStart} max={maxStart} step={1} value={start} disabled={maxStart <= minStart} aria-label={t("pick.start")} aria-valuetext={hh(start)} onChange={(e) => (setFrom(Number(e.target.value)), setBooked(null))} />
        </div>
        <div className="seg">
          {LENGTHS.map((l) => (
            <button key={l} aria-pressed={l === len} onClick={() => (setLen(l), setBooked(null))}>
              {t("pick.hours", { count: l })}
            </button>
          ))}
        </div>
      </div>

      {!fits && <p className="lead">{hours ? t("pick.tooLong") : t("pick.closed")}</p>}

      <div className="grid">
        <div className="fls">
          {[...space.floors].map((f, i) => [f, i] as const).reverse().map(([f, i]) => (
            <button key={f.id} aria-pressed={i === floorIx} onClick={() => changeFloor(i)}>
              <span className="wn">
                {f.rooms.map((r) => (
                  <i key={r.id} className={i === floorIx && freeIn(r) ? "l" : ""} />
                ))}
              </span>
              {(locale === "ar" && f.nameAr) || f.nameEn}
              <small>{i === floorIx && !avail.loading ? t("roomsFree", { free: floor.rooms.filter((r) => freeIn(r)).length, total: floor.rooms.length }) : t("rooms", { count: f.rooms.length })}</small>
            </button>
          ))}
        </div>

        <div className="pane">
          <div className="ph0">
            <h3>{(locale === "ar" && floor.nameAr) || floor.nameEn}</h3>
            {room && !booked && <button onClick={leave}>{t("wholeFloor")}</button>}
          </div>
          <FloorPlan
            floor={planFloor}
            floorKey={floor.id}
            label={t("planLabel")}
            zoomTo={booked ? null : roomId}
            view={{ selected: roomId, seats: view.seats, counts: view.counts, full: view.full }}
            onRoom={(id) => {
              const r = floor.rooms.find((x) => x.id === id);
              if (!r || booked) return;
              r.id === roomId ? leave() : choose(r);
            }}
            onSeat={onSeat}
          />
          <div className="key">
            <span>
              <i />
              {t("key.free")}
            </span>
            <span>
              <i className="t" />
              {t("key.taken")}
            </span>
            <span>
              <i className="m" />
              {t("key.yours")}
            </span>
          </div>
        </div>

        <aside className="side" aria-live="polite">
          {!room && (
            <>
              <h2>{(locale === "ar" && floor.nameAr) || floor.nameEn}</h2>
              <div className="rl" style={{ marginTop: ".8rem" }}>
                {floor.rooms.map((r, i) => {
                  const k = kindFromDb(r.type);
                  const q = freeIn(r);
                  return (
                    <button key={r.id} className={q || !loaded(r) ? "" : "no"} onClick={() => choose(r)}>
                      <b>{i + 1}</b>
                      <span>
                        {roomName(r, locale)}
                        <small>{tp(`kinds.${k}`)}</small>
                      </span>
                      <em>{!loaded(r) ? "" : !q ? t("taken") : r.bookingUnit === "whole" ? t("free") : t("freeCount", { count: q })}</em>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {room && kind && booked && (
            <div className="tk">
              <div className="o">
                <h2>{booked.status === "held" ? t("ticket.requested") : t("ticket.yours")}</h2>
              </div>
              <dl>
                <div>
                  <dt>{t("ticket.where")}</dt>
                  <dd>{roomName(room, locale)}</dd>
                </div>
                <div>
                  <dt>{t("ticket.booked")}</dt>
                  <dd>{style === "seat" ? t("seatsCount", { count: seatIds.length }) : style === "spot" ? t("placesCount", { count: places }) : t("wholeRoom")}</dd>
                </div>
                <div>
                  <dt>{t("ticket.when")}</dt>
                  <dd>
                    {when.format(new Date(`${date}T12:00:00Z`))} {Number(date.slice(8))}
                    <br />
                    <span className="num">
                      {hh(start)} – {hh(start + len)}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>{t("ticket.payThere")}</dt>
                  <dd className="num">{total}</dd>
                </div>
                {booked.checkInCode && (
                  <div>
                    <dt>{t("ticket.code")}</dt>
                    <dd className="num">{booked.checkInCode}</dd>
                  </div>
                )}
              </dl>
              {booked.status === "held" && <p className="sm" style={{ marginBottom: "1rem" }}>{t("ticket.hostAnswers")}</p>}
              <button className="btn soft" onClick={() => (setBooked(null), leave())}>
                {t("ticket.another")}
              </button>
            </div>
          )}

          {room && kind && !booked && (
            <>
              <button className="bkb" onClick={leave}>
                <Icon name="back" flip />
                {t("allRooms")}
              </button>
              <button className="ph" style={{ width: "100%", position: "relative", display: "block", aspectRatio: "16/10" }} onClick={() => onGallery(room.id)}>
                <Photo src={room.images[0]?.url ?? ROOM_PHOTO[kind]} sizes="26rem" />
                <span className="live" style={{ position: "absolute", insetInlineStart: ".7rem", bottom: ".7rem" }}>
                  {room.images.length > 1 ? t("seePhotos", { count: room.images.length }) : t("seePhoto")}
                </span>
              </button>
              <h2>{roomName(room, locale)}</h2>
              <p>
                {tp(`kinds.${kind}`)}
                {room.capacity > 1 ? `, ${t("upTo", { count: room.capacity })}` : ""}
              </p>
              {room.amenities.length > 0 && (
                <ul className="tags">
                  {room.amenities.map((a) => (
                    <li key={a.slug}>{locale === "ar" ? a.nameAr : a.nameEn}</li>
                  ))}
                </ul>
              )}
              {style === "spot" && freeIn(room) > 0 && (
                <div className="stp">
                  <button aria-label={t("fewer")} onClick={() => setPlaces(Math.max(1, places - 1))}>
                    −
                  </button>
                  {t("placesCount", { count: places })}
                  <button aria-label={t("more")} onClick={() => setPlaces(Math.min(freeIn(room), places + 1))}>
                    +
                  </button>
                </div>
              )}
              <div className="tot">
                <span>
                  {!freeIn(room) && loaded(room)
                    ? t("takenThen")
                    : style === "seat"
                      ? seatIds.length
                        ? t("seatsCount", { count: seatIds.length })
                        : t("pickSeat")
                      : style === "spot"
                        ? t("placesFree", { count: freeIn(room) })
                        : t("wholeRoom")}
                </span>
                <strong className="num">{ready ? total : ""}</strong>
              </div>
              {quote?.issue && quote.issue.rule !== "full" && <p className="sm">{quote.issue.message}</p>}
              {hosting ? (
                <ModeSwitch to="booking" className="btn" stay onDone={() => setProblem(null)} />
              ) : (
                <button className="btn" disabled={!canBook} onClick={book}>
                  {sending ? t("sending") : ask ? t("ask") : t("book")}
                </button>
              )}
              <p className="sm" role="status">
                {hosting || problem === "mode" ? m("bookText") : problem === "taken" ? t("errors.taken") : problem ? t("errors.failed") : t("payNote")}
              </p>
            </>
          )}
        </aside>
      </div>

      <div className={`bar ${room && !booked ? "on" : ""}`}>
        {room && (
          <>
            <span>
              <b>{roomName(room, locale)}</b>
              <br />
              <span className="num">{ready ? total : ""}</span>
            </span>
            {hosting ? (
              <ModeSwitch to="booking" className="btn" stay onDone={() => setProblem(null)} />
            ) : (
              <button className="btn" disabled={!canBook} onClick={book}>
                {ask ? t("ask") : t("book")}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
