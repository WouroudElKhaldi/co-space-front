import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { isOverlapError } from "@/db/errors";
import * as s from "@/db/schema";
import { expireHolds } from "@/features/bookings/repository";
import { accessSpace, type Permission } from "@/features/team/permissions";
import { writeAudit } from "@/lib/audit";
import { conflict, invalid, notFound } from "@/lib/errors";
import type { SessionUser } from "@/lib/http";
import { addDays, localParts, timeToMinutes, zonedInstant } from "@/lib/time";
import * as repo from "./repository";
import type { CreateClosureBody } from "./schema";

const HOUR = 60 * 60 * 1000;
const MAX_RANGE_DAYS = 62;

async function manageable(user: SessionUser, slug: string, permission: Permission) {
  // Without the permission, a space looks exactly like one that does not exist.
  const space = await accessSpace(user, slug, permission);
  if (!space) throw notFound("Space not found");
  return space;
}

function rangeFrom(q: { date?: string; from?: string; to?: string }, timezone: string) {
  const fromDate = q.date ?? q.from!;
  const toDate = q.date ? addDays(q.date, 1) : q.to!;
  const from = zonedInstant(fromDate, 0, timezone);
  const to = zonedInstant(toDate, 0, timezone);
  if (!(to > from)) throw invalid("The end must be after the start");
  if ((to.getTime() - from.getTime()) / (24 * HOUR) > MAX_RANGE_DAYS + 1) throw invalid(`Ask for at most ${MAX_RANGE_DAYS} days at once`);
  return { from, to, fromDate, toDate };
}

/** The bookings of my space on one day, or in a range, with who made them. */
export async function listSpaceBookings(input: { user: SessionUser; slug: string; query: { date?: string; from?: string; to?: string; roomId?: string; status?: "held" | "confirmed" | "declined" | "expired" | "cancelled" }; now?: Date }) {
  const now = input.now ?? new Date();
  const space = await manageable(input.user, input.slug, "bookings.view");
  const { from, to } = rangeFrom(input.query, space.timezone);
  // Requests nobody answered in time are shown as expired, not as waiting.
  await expireHolds(db, now, { spaceId: space.id });
  const items = await repo.bookingsInRange(db, space.id, from, to, { roomId: input.query.roomId, statuses: input.query.status ? [input.query.status] : ["held", "confirmed"] });
  return { timezone: space.timezone, from, to, items };
}

export async function listClosures(input: { user: SessionUser; slug: string; query: { from?: string; to?: string } }) {
  const space = await manageable(input.user, input.slug, "bookings.view");
  const now = new Date();
  const from = input.query.from ? zonedInstant(input.query.from, 0, space.timezone) : now;
  const to = input.query.to ? zonedInstant(input.query.to, 0, space.timezone) : new Date(from.getTime() + 400 * 24 * HOUR);
  const rows = await repo.closureRows(db, space.id, from, to);
  // One closure covers several seats, so the rows are folded back into one entry per closure.
  const groups = new Map<string, { groupId: string; startsAt: Date; endsAt: Date; reason: string | null; createdAt: Date; rooms: Map<string, string> }>();
  for (const r of rows) {
    const g = groups.get(r.groupId!) ?? { groupId: r.groupId!, startsAt: r.startsAt, endsAt: r.endsAt, reason: r.reason, createdAt: r.createdAt, rooms: new Map() };
    g.rooms.set(r.roomId, r.roomNameEn);
    groups.set(r.groupId!, g);
  }
  return { items: [...groups.values()].map(({ rooms, ...g }) => ({ ...g, rooms: [...rooms].map(([id, nameEn]) => ({ id, nameEn })) })) };
}

/**
 * Closes a room, or the whole space, for a time range. It writes under the same rooms locks and the same overlap
 * rule as bookings, so a closure can never cover a booking. If it would, nothing is written and the owner is told
 * which bookings are in the way.
 */
export async function createClosure(input: { user: SessionUser; slug: string; body: CreateClosureBody; now?: Date }) {
  const now = input.now ?? new Date();
  const { body } = input;
  const space = await manageable(input.user, input.slug, "bookings.manage");
  if (!(body.endsAt > body.startsAt)) throw invalid("The end must be after the start");
  if (body.endsAt <= now) throw invalid("That time is already past");
  if ((body.endsAt.getTime() - body.startsAt.getTime()) / (24 * HOUR) > 400) throw invalid("A closure can last at most 400 days");

  const targets = await repo.closableResources(db, space.id, body.roomId);
  if (targets.length === 0) throw body.roomId ? notFound("Room not found") : invalid("This space has nothing to close yet");
  const roomIds = [...new Set(targets.map((t) => t.roomId))];
  const groupId = randomUUID();

  try {
    await db.transaction(async (tx) => {
      await repo.lockRoomsById(tx, roomIds);
      await expireHolds(tx, now, { spaceId: space.id });
      const clashes = await repo.clashingBookings(tx, targets.map((t) => t.resourceId), body.startsAt, body.endsAt);
      if (clashes.length) throw conflict("Some of that time is already booked", { bookings: clashes });
      await tx.insert(s.occupancy).values(
        targets.map((t) => ({ resourceId: t.resourceId, startsAt: body.startsAt, endsAt: body.endsAt, kind: "closure" as const, reason: body.reason, groupId, createdBy: input.user.id })),
      );
      await writeAudit(tx, { actorId: input.user.id, action: "closure.added", entity: "closure", entityId: groupId, data: { roomIds, startsAt: body.startsAt, endsAt: body.endsAt } });
    });
  } catch (error) {
    // Another closure, or a booking that slipped in, is caught by the database rule.
    if (isOverlapError(error)) throw conflict("Some of that time is already booked or closed");
    throw error;
  }
  return { groupId, rooms: roomIds.length, places: targets.length };
}

/** Opens a closure again. The rows stay as history, switched off. */
export async function removeClosure(input: { user: SessionUser; slug: string; groupId: string }) {
  const space = await manageable(input.user, input.slug, "bookings.manage");
  return db.transaction(async (tx) => {
    const rows = await repo.closureGroupRooms(tx, space.id, input.groupId);
    if (rows.length === 0) throw notFound("Closure not found");
    await repo.lockRoomsById(tx, [...new Set(rows.map((r) => r.roomId))]);
    await tx.update(s.occupancy).set({ active: false }).where(and(inArray(s.occupancy.id, rows.map((r) => r.id)), eq(s.occupancy.active, true)));
    await writeAudit(tx, { actorId: input.user.id, action: "closure.removed", entity: "closure", entityId: input.groupId });
    return { removed: true };
  });
}

/** Booked place-hours against the place-hours on offer, for each local day: the occupancy chart. */
export async function occupancyStats(input: { user: SessionUser; slug: string; query: { from: string; to: string }; now?: Date }) {
  const now = input.now ?? new Date();
  const space = await manageable(input.user, input.slug, "reports.view");
  const { from, to, fromDate, toDate } = rangeFrom({ from: input.query.from, to: input.query.to }, space.timezone);
  const [hours, places, booked] = await Promise.all([repo.openingHours(db, space.id), repo.activeResourceCount(db, space.id), repo.bookedRows(db, space.id, from, to, now)]);

  const days: { date: string; bookedHours: number; capacityHours: number; occupancy: number }[] = [];
  for (let date = fromDate; date < toDate; date = addDays(date, 1)) {
    const start = zonedInstant(date, 0, space.timezone);
    const end = zonedInstant(addDays(date, 1), 0, space.timezone);
    const weekday = localParts(zonedInstant(date, 12 * 60, space.timezone), space.timezone).weekday;
    const openHours = hours.filter((h) => h.weekday === weekday).reduce((sum, h) => sum + (timeToMinutes(h.closesAt) - timeToMinutes(h.opensAt)) / 60, 0);
    const bookedHours = booked.reduce((sum, r) => sum + Math.max(0, Math.min(r.endsAt.getTime(), end.getTime()) - Math.max(r.startsAt.getTime(), start.getTime())) / HOUR, 0);
    const capacityHours = openHours * places;
    days.push({ date, bookedHours: Math.round(bookedHours * 100) / 100, capacityHours, occupancy: capacityHours > 0 ? Math.round(Math.min(1, bookedHours / capacityHours) * 1000) / 1000 : 0 });
  }
  return { timezone: space.timezone, places, days };
}
