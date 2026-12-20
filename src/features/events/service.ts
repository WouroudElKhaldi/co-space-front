import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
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

export async function listEvents(query: { limit: number; cursor?: string; spaceSlug?: string; city?: string; kind?: "social" | "learn" | "talk" | "quiet"; locale: string }, now = new Date()) {
  const after = decodeCursor(query.cursor, cursorSchema);
  const rows = await repo.listUpcoming(db, { ...query, now, after });
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return { items: page.map((e) => present(e)), nextCursor: rows.length > query.limit && last ? encodeCursor({ startsAt: last.startsAt.toISOString(), id: last.id }) : null };
}

export async function getEvent(id: string, viewer: SessionUser | null, locale = "en") {
  const event = await repo.findEvent(db, id, locale);
  // An event of a space that is not approved is only visible to the people who manage it.
  const visible = event && (event.spaceStatus === "approved" || (viewer && canManageEvent(viewer, event)));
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

export async function createEvent(input: { user: SessionUser; spaceSlug: string; body: CreateEventBody; now?: Date }) {
  const now = input.now ?? new Date();
  const space = await repo.spaceBySlug(db, input.spaceSlug);
  if (!space) throw notFound("Space not found");
  if (!canManageEvent(input.user, space)) throw space.status === "approved" ? forbidden() : notFound("Space not found");
  if (space.status !== "approved") throw conflict("The space must be approved first");
  await checkEventFields(space.id, input.body, now);
  const [created] = await db
    .insert(s.events)
    .values({ spaceId: space.id, ...input.body, roomId: input.body.roomId ?? null })
    .returning({ id: s.events.id });
  return getEvent(created!.id, input.user);
}

export async function updateEvent(input: { user: SessionUser; eventId: string; body: UpdateEventBody; now?: Date }) {
  const now = input.now ?? new Date();
  const event = await repo.findEvent(db, input.eventId);
  if (!event) throw notFound("Event not found");
  if (!canManageEvent(input.user, event)) throw notFound("Event not found");
  if (event.cancelledAt) throw conflict("This event was cancelled");
  const merged = {
    startsAt: input.body.startsAt ?? event.startsAt,
    endsAt: input.body.endsAt ?? event.endsAt,
    capacity: input.body.capacity ?? event.capacity,
    roomId: input.body.roomId === undefined ? event.roomId : input.body.roomId,
  };
  if (input.body.startsAt && input.body.startsAt.getTime() !== event.startsAt.getTime()) await checkEventFields(event.spaceId, merged, now);
  else if (!(merged.endsAt > merged.startsAt)) throw invalid("The end must be after the start");

  await db.transaction(async (tx) => {
    await repo.lockEvent(tx, event.id);
    // Never cut the capacity below the people who already have a place.
    if (merged.capacity < (await repo.countGoing(tx, event.id))) throw conflict("More people than that already have a place");
    await tx.update(s.events).set({ ...input.body, roomId: merged.roomId }).where(eq(s.events.id, event.id));
  });
  return getEvent(event.id, input.user);
}

export async function cancelEvent(input: { user: SessionUser; eventId: string; now?: Date }) {
  const now = input.now ?? new Date();
  const event = await repo.findEvent(db, input.eventId);
  if (!event || !canManageEvent(input.user, event)) throw notFound("Event not found");
  if (event.cancelledAt) return getEvent(event.id, input.user);
  await db.transaction(async (tx) => {
    await repo.lockEvent(tx, event.id);
    await tx.update(s.events).set({ cancelledAt: now }).where(eq(s.events.id, event.id));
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
  if (!event || !canManageEvent(user, event)) throw notFound("Event not found");
  return { items: await repo.attendees(db, eventId) };
}
