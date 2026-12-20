import { and, asc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import * as s from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Executor = typeof db | Tx;

const going = sql<number>`(select count(*)::int from event_rsvps r where r.event_id = ${s.events.id} and r.status = 'going')`;

/** The signed-in person's own place at an event: 'going', 'cancelled', or null when they never took one. */
export const rsvpOf = (userId: string) => sql<"going" | "cancelled" | null>`(select r.status from event_rsvps r where r.event_id = ${s.events.id} and r.user_id = ${userId})`;

export const eventColumns = {
  id: s.events.id,
  spaceId: s.events.spaceId,
  spaceSlug: s.spaces.slug,
  ownerId: s.spaces.ownerId,
  spaceStatus: s.spaces.status,
  spaceName: s.spaceTranslations.name,
  roomId: s.events.roomId,
  title: s.events.title,
  titleAr: s.events.titleAr,
  description: s.events.description,
  descriptionAr: s.events.descriptionAr,
  startsAt: s.events.startsAt,
  endsAt: s.events.endsAt,
  capacity: s.events.capacity,
  cancelledAt: s.events.cancelledAt,
  kind: s.events.kind,
  coverUrl: s.events.coverUrl,
  hostName: s.events.hostName,
  schedule: s.events.schedule,
  citySlug: s.cities.slug,
  cityNameEn: s.cities.nameEn,
  cityNameAr: s.cities.nameAr,
  seatsTaken: going,
};

const base = (ex: Executor, locale: string, viewerId?: string) =>
  ex
    .select(viewerId ? { ...eventColumns, myRsvp: rsvpOf(viewerId) } : eventColumns)
    .from(s.events)
    .innerJoin(s.spaces, eq(s.spaces.id, s.events.spaceId))
    .innerJoin(s.cities, eq(s.cities.id, s.spaces.cityId))
    .leftJoin(s.spaceTranslations, and(eq(s.spaceTranslations.spaceId, s.spaces.id), eq(s.spaceTranslations.locale, locale)));

export async function findEvent(ex: Executor, id: string, locale = "en") {
  const [row] = await base(ex, locale).where(eq(s.events.id, id));
  return row ?? null;
}

// Days are Beirut days, whatever the time zone of the space.
export const EVENT_TZ = "Asia/Beirut";
const dayOf = sql<string>`to_char(${s.events.startsAt} at time zone 'Asia/Beirut', 'YYYY-MM-DD')`;

type Filters = { spaceSlug?: string; city?: string; kind?: (typeof s.eventKindEnum.enumValues)[number]; from: Date; to?: Date };

const where = (f: Filters) =>
  and(
    eq(s.spaces.status, "approved"),
    isNull(s.events.cancelledAt),
    gte(s.events.startsAt, f.from),
    f.to ? lt(s.events.startsAt, f.to) : undefined,
    f.spaceSlug ? eq(s.spaces.slug, f.spaceSlug) : undefined,
    f.city ? eq(s.cities.slug, f.city) : undefined,
    f.kind ? eq(s.events.kind, f.kind) : undefined,
  );

/** Events in start order, from `from` (and before `to`), one page at a time. */
export function listEventsBetween(ex: Executor, f: Filters & { locale: string; limit: number; viewerId?: string; after?: { startsAt: string; id: string } }) {
  return base(ex, f.locale, f.viewerId)
    .where(and(where(f), f.after ? sql`(${s.events.startsAt}, ${s.events.id}) > (${new Date(f.after.startsAt)}, ${f.after.id})` : undefined))
    .orderBy(asc(s.events.startsAt), asc(s.events.id))
    .limit(f.limit + 1);
}

/** How many events start on each Beirut day, under the same filters. */
export async function countByDay(ex: Executor, f: Filters) {
  const rows = await ex
    .select({ date: dayOf, n: sql<number>`count(*)::int` })
    .from(s.events)
    .innerJoin(s.spaces, eq(s.spaces.id, s.events.spaceId))
    .innerJoin(s.cities, eq(s.cities.id, s.spaces.cityId))
    .where(where(f))
    .groupBy(dayOf)
    .orderBy(dayOf);
  return rows;
}

export const dayOfStart = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: EVENT_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/** Serialises everyone taking a place at this event, so the last place cannot be given twice. */
export const lockEvent = (tx: Tx, id: string) => tx.select({ id: s.events.id, capacity: s.events.capacity, startsAt: s.events.startsAt, cancelledAt: s.events.cancelledAt }).from(s.events).where(eq(s.events.id, id)).for("update");

export async function countGoing(ex: Executor, eventId: string) {
  const [row] = await ex.select({ n: sql<number>`count(*)::int` }).from(s.eventRsvps).where(and(eq(s.eventRsvps.eventId, eventId), eq(s.eventRsvps.status, "going")));
  return row!.n;
}

export async function findRsvp(ex: Executor, eventId: string, userId: string) {
  const [row] = await ex.select({ status: s.eventRsvps.status }).from(s.eventRsvps).where(and(eq(s.eventRsvps.eventId, eventId), eq(s.eventRsvps.userId, userId)));
  return row ?? null;
}

export const setRsvp = (ex: Executor, eventId: string, userId: string, status: "going" | "cancelled") =>
  ex
    .insert(s.eventRsvps)
    .values({ eventId, userId, status })
    .onConflictDoUpdate({ target: [s.eventRsvps.eventId, s.eventRsvps.userId], set: { status, createdAt: new Date() } });

export const attendees = (ex: Executor, eventId: string) =>
  ex
    .select({ userId: s.user.id, name: s.user.name, email: s.user.email, since: s.eventRsvps.createdAt })
    .from(s.eventRsvps)
    .innerJoin(s.user, eq(s.user.id, s.eventRsvps.userId))
    .where(and(eq(s.eventRsvps.eventId, eventId), eq(s.eventRsvps.status, "going")))
    .orderBy(asc(s.eventRsvps.createdAt));

export const goingUserIds = (ex: Executor, eventId: string) =>
  ex.select({ userId: s.eventRsvps.userId }).from(s.eventRsvps).where(and(eq(s.eventRsvps.eventId, eventId), eq(s.eventRsvps.status, "going")));

export const roomOfSpace = async (ex: Executor, spaceId: string, roomId: string) => {
  const [row] = await ex
    .select({ id: s.rooms.id, capacity: s.rooms.capacity, type: s.rooms.type })
    .from(s.rooms)
    .innerJoin(s.floors, eq(s.floors.id, s.rooms.floorId))
    .where(and(eq(s.rooms.id, roomId), eq(s.floors.spaceId, spaceId)));
  return row ?? null;
};

export const spaceBySlug = async (ex: Executor, slug: string) => {
  const [row] = await ex.select({ id: s.spaces.id, ownerId: s.spaces.ownerId, status: s.spaces.status }).from(s.spaces).where(eq(s.spaces.slug, slug));
  return row ?? null;
};

/** Frees the places an event was holding. */
export const releaseEventPlaces = (tx: Tx, eventId: string) =>
  tx.update(s.occupancy).set({ active: false }).where(and(eq(s.occupancy.eventId, eventId), eq(s.occupancy.active, true)));
