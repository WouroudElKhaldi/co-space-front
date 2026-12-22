import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { addDays, zonedInstant } from "@/lib/time";
import { isOverlapError } from "@/db/errors";
import { expireHolds } from "@/features/bookings/repository";
import * as studio from "@/features/studio/repository";
import { decodeCursor, encodeCursor, type SessionUser } from "@/lib/http";
import { canManageEvent } from "./policy";
import * as repo from "./repository";
import type { CreateEventBody, UpdateEventBody } from "./schema";

type Row = NonNullable<Awaited<ReturnType<typeof repo.findEvent>>>;

const present = (e: Row, myRsvp?: "going" | "cancelled" | null) => ({
  id: e.id,
  spaceSlug: e.spaceSlug,
  spaceName: e.spaceName ?? e.spaceSlug,
  roomId: e.roomId,
  title: e.title,
  titleAr: e.titleAr,
  description: e.description,
  descriptionAr: e.descriptionAr,
  startsAt: e.startsAt,
  endsAt: e.endsAt,
  capacity: e.capacity,
  seatsTaken: e.seatsTaken,
  seatsLeft: Math.max(0, e.capacity - e.seatsTaken),
  cancelled: e.cancelledAt !== null,
  kind: e.kind,
  coverUrl: e.coverUrl,
  hostName: e.hostName,
  schedule: e.schedule,
  city: { slug: e.citySlug, nameEn: e.cityNameEn, nameAr: e.cityNameAr },
  ...(myRsvp !== undefined ? { myRsvp } : {}),
});

const cursorSchema = z.object({ startsAt: z.string(), id: z.string() });

type ListQuery = { limit: number; cursor?: string; spaceSlug?: string; city?: string; kind?: "social" | "learn" | "talk" | "quiet"; from?: string; to?: string; locale: string };

function dayRange(from: string | undefined, to: string | undefined, now: Date) {
  const start = from ? zonedInstant(from, 0, repo.EVENT_TZ) : now;
  const end = to ? zonedInstant(addDays(to, 1), 0, repo.EVENT_TZ) : undefined;
  if (end && !(end > start)) throw invalid("The end must not be before the start");
  if (end && (end.getTime() - start.getTime()) / 86_400_000 > 400) throw invalid("Ask for at most a year at once");
  return { from: start, to: end };
}

/**
 * Events in start order. Any number of events may share a day; each item carries its Beirut `day`, and `dayTotals`
 * says how many events the whole day has under the same filters, so a page that stops in the middle of a day says so.
 * Without `from` it lists what is still to come; with `from`/`to` (Beirut days, both included) it lists that range, past or not.
 */
export async function listEvents(query: ListQuery, now = new Date(), viewer: SessionUser | null = null) {
  const after = decodeCursor(query.cursor, cursorSchema);
  const range = dayRange(query.from, query.to, now);
  const filters = { spaceSlug: query.spaceSlug, city: query.city, kind: query.kind };
  const rows = await repo.listEventsBetween(db, { ...filters, ...range, locale: query.locale, limit: query.limit, viewerId: viewer?.id, after });
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  const items = page.map((e) => ({ ...present(e, viewer ? ("myRsvp" in e ? (e.myRsvp as "going" | "cancelled" | null) : null) : undefined), day: repo.dayOfStart(e.startsAt) }));
  const days = [...new Set(items.map((i) => i.day))];
  const dayTotals: Record<string, number> = {};
  if (days.length) {
    // The totals for the days on this page, whatever part of each day is on other pages.
    const totals = await repo.countByDay(db, { ...filters, from: zonedInstant(days[0]!, 0, repo.EVENT_TZ), to: zonedInstant(addDays(days.at(-1)!, 1), 0, repo.EVENT_TZ) });
    for (const row of totals) if (days.includes(row.date)) dayTotals[row.date] = row.n;
  }
  return { items, dayTotals, nextCursor: rows.length > query.limit && last ? encodeCursor({ startsAt: last.startsAt.toISOString(), id: last.id }) : null };
}

/** For the calendar: the number of events on each day of a month (every day is listed, many are 0). */
export async function eventCalendar(query: { month: string; spaceSlug?: string; city?: string; kind?: "social" | "learn" | "talk" | "quiet" }) {
  const first = `${query.month}-01`;
  const [year, month] = query.month.split("-").map(Number) as [number, number];
  const next = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
  const rows = await repo.countByDay(db, { spaceSlug: query.spaceSlug, city: query.city, kind: query.kind, from: zonedInstant(first, 0, repo.EVENT_TZ), to: zonedInstant(next, 0, repo.EVENT_TZ) });
  const counts = new Map(rows.map((r) => [r.date, r.n]));
  const days: { date: string; count: number }[] = [];
  for (let date = first; date < next; date = addDays(date, 1)) days.push({ date, count: counts.get(date) ?? 0 });
  return { month: query.month, timezone: repo.EVENT_TZ, days };
}

export async function getEvent(id: string, viewer: SessionUser | null, locale = "en") {
  const event = await repo.findEvent(db, id, locale);
  // An event of a space that is not approved is only visible to the people who manage it.
  const visible = event && (event.spaceStatus === "approved" || (viewer && (await canManageEvent(viewer, event))));
  if (!event || !visible) throw notFound("Event not found");
  const mine = viewer ? ((await repo.findRsvp(db, id, viewer.id))?.status ?? null) : undefined;
  return present(event, mine);
}

/** Takes a place. Two people asking for the last place at once: one gets it, the other gets a 409. */
export async function rsvp(input: { user: SessionUser; eventId: string; now?: Date }) {
  const now = input.now ?? new Date();
  const event = await repo.findEvent(db, input.eventId);
  if (!event || event.spaceStatus !== "approved") throw notFound("Event not found");

  await db.transaction(async (tx) => {
    const [locked] = await repo.lockEvent(tx, input.eventId);
    if (!locked || locked.cancelledAt) throw conflict("This event was cancelled");
    if (locked.startsAt <= now) throw conflict("This event has already started");
    const existing = await repo.findRsvp(tx, input.eventId, input.user.id);
    if (existing?.status === "going") return; // asking twice is fine
    if ((await repo.countGoing(tx, input.eventId)) >= locked.capacity) throw conflict("This event is full");
    await repo.setRsvp(tx, input.eventId, input.user.id, "going");
    await writeAudit(tx, { actorId: input.user.id, action: "event.rsvp", entity: "event", entityId: input.eventId });
  });
  return getEvent(input.eventId, input.user);
}

export async function cancelRsvp(input: { user: SessionUser; eventId: string }) {
  const event = await repo.findEvent(db, input.eventId);
  if (!event || event.spaceStatus !== "approved") throw notFound("Event not found");
  await db.transaction(async (tx) => {
    await repo.lockEvent(tx, input.eventId);
    const existing = await repo.findRsvp(tx, input.eventId, input.user.id);
    if (existing?.status !== "going") return; // nothing to undo
    await repo.setRsvp(tx, input.eventId, input.user.id, "cancelled");
    await writeAudit(tx, { actorId: input.user.id, action: "event.rsvp_cancelled", entity: "event", entityId: input.eventId });
  });
  return getEvent(input.eventId, input.user);
}

async function checkEventFields(spaceId: string, fields: { startsAt: Date; endsAt: Date; capacity: number; roomId?: string | null }, now: Date) {
  if (!(fields.endsAt > fields.startsAt)) throw invalid("The end must be after the start");
  if (fields.startsAt <= now) throw invalid("The event must start in the future");
  if (fields.roomId) {
    const room = await repo.roomOfSpace(db, spaceId, fields.roomId);
    if (!room) throw invalid("That room does not belong to this space");
    if (fields.capacity > room.capacity) throw invalid(`That room holds ${room.capacity} people`);
  }
}

/**
 * An event in a room takes every place of that room for its time, under the same room lock and overlap rule as bookings:
 * two events cannot share a room at the same time, a booking cannot cover an event, and an event cannot be put over a booking.
 */
async function takeRoom(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], input: { spaceId: string; eventId: string; roomId: string; startsAt: Date; endsAt: Date; userId: string; now: Date }) {
  const targets = await studio.closableResources(tx, input.spaceId, input.roomId);
  if (targets.length === 0) throw invalid("That room cannot be used right now");
  await studio.lockRoomsById(tx, [input.roomId]);
  await expireHolds(tx, input.now, { spaceId: input.spaceId });
  const clashes = await studio.clashingBookings(tx, targets.map((t) => t.resourceId), input.startsAt, input.endsAt);
  if (clashes.length) throw conflict("That room is already booked at that time", { bookings: clashes });
  await tx.insert(s.occupancy).values(
    targets.map((t) => ({ resourceId: t.resourceId, startsAt: input.startsAt, endsAt: input.endsAt, kind: "event" as const, eventId: input.eventId, reason: "event", createdBy: input.userId })),
  );
}

const roomBusy = (error: unknown) => (isOverlapError(error) ? conflict("That room is already in use at that time") : error);

export async function createEvent(input: { user: SessionUser; spaceSlug: string; body: CreateEventBody; now?: Date }) {
  const now = input.now ?? new Date();
  const space = await repo.spaceBySlug(db, input.spaceSlug);
  if (!space) throw notFound("Space not found");
  if (!(await canManageEvent(input.user, space))) throw space.status === "approved" ? forbidden() : notFound("Space not found");
  if (space.status !== "approved") throw conflict("The space must be approved first");
  await checkEventFields(space.id, input.body, now);
  let id: string;
  try {
    id = await db.transaction(async (tx) => {
      // Lock the room before anything references it, or two events can deadlock on the foreign key.
      if (input.body.roomId) await studio.lockRoomsById(tx, [input.body.roomId]);
      const [created] = await tx
        .insert(s.events)
        .values({ spaceId: space.id, ...input.body, roomId: input.body.roomId ?? null })
        .returning({ id: s.events.id });
      if (input.body.roomId) await takeRoom(tx, { spaceId: space.id, eventId: created!.id, roomId: input.body.roomId, startsAt: input.body.startsAt, endsAt: input.body.endsAt, userId: input.user.id, now });
      return created!.id;
    });
  } catch (error) {
    throw roomBusy(error);
  }
  return getEvent(id, input.user);
}

export async function updateEvent(input: { user: SessionUser; eventId: string; body: UpdateEventBody; now?: Date }) {
  const now = input.now ?? new Date();
  const event = await repo.findEvent(db, input.eventId);
  if (!event) throw notFound("Event not found");
  if (!(await canManageEvent(input.user, event))) throw notFound("Event not found");
  if (event.cancelledAt) throw conflict("This event was cancelled");
  const merged = {
    startsAt: input.body.startsAt ?? event.startsAt,
    endsAt: input.body.endsAt ?? event.endsAt,
    capacity: input.body.capacity ?? event.capacity,
    roomId: input.body.roomId === undefined ? event.roomId : input.body.roomId,
  };
  if (input.body.startsAt && input.body.startsAt.getTime() !== event.startsAt.getTime()) await checkEventFields(event.spaceId, merged, now);
  else if (!(merged.endsAt > merged.startsAt)) throw invalid("The end must be after the start");

  const moved = merged.roomId !== event.roomId || merged.startsAt.getTime() !== event.startsAt.getTime() || merged.endsAt.getTime() !== event.endsAt.getTime();
  try {
    await db.transaction(async (tx) => {
      if (moved && merged.roomId) await studio.lockRoomsById(tx, [merged.roomId]);
      await repo.lockEvent(tx, event.id);
      // Never cut the capacity below the people who already have a place.
      if (merged.capacity < (await repo.countGoing(tx, event.id))) throw conflict("More people than that already have a place");
      await tx.update(s.events).set({ ...input.body, roomId: merged.roomId }).where(eq(s.events.id, event.id));
      if (moved) {
        await repo.releaseEventPlaces(tx, event.id);
        if (merged.roomId) await takeRoom(tx, { spaceId: event.spaceId, eventId: event.id, roomId: merged.roomId, startsAt: merged.startsAt, endsAt: merged.endsAt, userId: input.user.id, now });
      }
    });
  } catch (error) {
    throw roomBusy(error);
  }
  return getEvent(event.id, input.user);
}

export async function cancelEvent(input: { user: SessionUser; eventId: string; now?: Date }) {
  const now = input.now ?? new Date();
  const event = await repo.findEvent(db, input.eventId);
  if (!event || !(await canManageEvent(input.user, event))) throw notFound("Event not found");
  if (event.cancelledAt) return getEvent(event.id, input.user);
  await db.transaction(async (tx) => {
    await repo.lockEvent(tx, event.id);
    await tx.update(s.events).set({ cancelledAt: now }).where(eq(s.events.id, event.id));
    await repo.releaseEventPlaces(tx, event.id);
    const people = await repo.goingUserIds(tx, event.id);
    if (people.length) {
      await tx.insert(s.notifications).values(
        people.map((p) => ({ userId: p.userId, type: "event.cancelled", title: "An event was cancelled", body: event.title, data: { eventId: event.id } })),
      );
    }
    await writeAudit(tx, { actorId: input.user.id, action: "event.cancelled", entity: "event", entityId: event.id });
  });
  return getEvent(event.id, input.user);
}

export async function listAttendees(user: SessionUser, eventId: string) {
  const event = await repo.findEvent(db, eventId);
  if (!event || !(await canManageEvent(user, event))) throw notFound("Event not found");
  return { items: await repo.attendees(db, eventId) };
}
