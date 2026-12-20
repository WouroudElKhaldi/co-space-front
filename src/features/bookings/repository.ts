import { and, asc, desc, eq, inArray, lt, gt, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import * as s from "@/db/schema";

// Database queries only. The service decides what is allowed; this file just reads and writes.

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Executor = typeof db | Tx;

export async function roomContext(ex: Executor, spaceSlug: string, roomId: string) {
  const [row] = await ex
    .select({
      roomId: s.rooms.id,
      roomType: s.rooms.type,
      roomNameEn: s.rooms.nameEn,
      roomNameAr: s.rooms.nameAr,
      capacity: s.rooms.capacity,
      bookingUnit: s.rooms.bookingUnit,
      roomMode: s.rooms.bookingMode,
      roomActive: s.rooms.active,
      spaceId: s.spaces.id,
      ownerId: s.spaces.ownerId,
      status: s.spaces.status,
      spaceMode: s.spaces.bookingMode,
      timezone: s.spaces.timezone,
      minBookingMinutes: s.spaces.minBookingMinutes,
      maxBookingMinutes: s.spaces.maxBookingMinutes,
      maxAdvanceDays: s.spaces.maxAdvanceDays,
      holdMinutes: s.spaces.holdMinutes,
    })
    .from(s.rooms)
    .innerJoin(s.floors, eq(s.floors.id, s.rooms.floorId))
    .innerJoin(s.spaces, eq(s.spaces.id, s.floors.spaceId))
    .where(and(eq(s.rooms.id, roomId), eq(s.spaces.slug, spaceSlug)));
  return row ?? null;
}

export const openingHours = (ex: Executor, spaceId: string) =>
  ex.select({ weekday: s.openingHours.weekday, opensAt: s.openingHours.opensAt, closesAt: s.openingHours.closesAt }).from(s.openingHours).where(eq(s.openingHours.spaceId, spaceId));

// Seats are numbered by their names (Seat 1, Seat 2 ... Seat 10), so they are put in that order, not in text order.
const byName = new Intl.Collator("en", { numeric: true });
export const activeResources = async (ex: Executor, roomId: string) =>
  (await ex.select({ id: s.resources.id, name: s.resources.name, x: s.resources.x, y: s.resources.y, rotation: s.resources.rotation, zone: s.resources.zone }).from(s.resources).where(and(eq(s.resources.roomId, roomId), eq(s.resources.active, true)))).sort((a, b) => byName.compare(a.name, b.name));

/** Active occupancy of a room inside a range. A hold whose time ran out counts as free. */
export const busyRanges = (ex: Executor, roomId: string, from: Date, to: Date, now: Date) =>
  ex
    .select({ resourceId: s.occupancy.resourceId, startsAt: s.occupancy.startsAt, endsAt: s.occupancy.endsAt })
    .from(s.occupancy)
    .innerJoin(s.resources, eq(s.resources.id, s.occupancy.resourceId))
    .leftJoin(s.bookings, eq(s.bookings.id, s.occupancy.bookingId))
    .where(
      and(
        eq(s.resources.roomId, roomId),
        eq(s.occupancy.active, true),
        lt(s.occupancy.startsAt, to),
        gt(s.occupancy.endsAt, from),
        // A closure has no booking, so the test is NULL for it: treat NULL as "not an expired hold".
        sql`not coalesce(${s.bookings.status} = 'held' and ${s.bookings.holdExpiresAt} <= ${now}, false)`,
      ),
    );

/** Serialises everyone booking the same room, so seats are counted one booking at a time. */
export const lockRoom = (ex: Tx, roomId: string) => ex.select({ id: s.rooms.id }).from(s.rooms).where(eq(s.rooms.id, roomId)).for("update");

/** Turns holds that ran out into expired bookings and frees their places. Returns the bookings it expired. */
export async function expireHolds(ex: Executor, now: Date, scope: { roomId?: string; spaceId?: string } = {}) {
  const expired = await ex
    .update(s.bookings)
    .set({ status: "expired", updatedAt: now })
    .where(
      and(
        eq(s.bookings.status, "held"),
        lt(s.bookings.holdExpiresAt, now),
        scope.roomId ? eq(s.bookings.roomId, scope.roomId) : undefined,
        scope.spaceId ? eq(s.bookings.spaceId, scope.spaceId) : undefined,
      ),
    )
    .returning({ id: s.bookings.id });
  if (expired.length) {
    await ex.update(s.occupancy).set({ active: false }).where(inArray(s.occupancy.bookingId, expired.map((b) => b.id)));
  }
  return expired;
}

/** The price of one resource per unit: its own rate if it has one, otherwise the room's. */
export async function ratesFor(ex: Executor, roomId: string, resourceIds: string[], unit: "hour" | "day" | "month") {
  const rows = await ex
    .select({ roomId: s.rates.roomId, resourceId: s.rates.resourceId, priceCents: s.rates.priceCents, currency: s.rates.currency })
    .from(s.rates)
    .where(and(eq(s.rates.unit, unit), or(eq(s.rates.roomId, roomId), inArray(s.rates.resourceId, resourceIds))));
  const roomRate = rows.find((r) => r.roomId === roomId);
  return resourceIds.map((id) => rows.find((r) => r.resourceId === id) ?? roomRate ?? null);
}

export const bookingColumns = {
  id: s.bookings.id,
  userId: s.bookings.userId,
  spaceId: s.bookings.spaceId,
  roomId: s.bookings.roomId,
  seats: s.bookings.seats,
  startsAt: s.bookings.startsAt,
  endsAt: s.bookings.endsAt,
  status: s.bookings.status,
  bookingMode: s.bookings.bookingMode,
  rateUnit: s.bookings.rateUnit,
  priceCents: s.bookings.priceCents,
  currency: s.bookings.currency,
  note: s.bookings.note,
  checkInCode: s.bookings.checkInCode,
  publicToken: s.bookings.publicToken,
  holdExpiresAt: s.bookings.holdExpiresAt,
  createdAt: s.bookings.createdAt,
};

export async function findByIdempotencyKey(ex: Executor, userId: string, key: string) {
  const [row] = await ex.select(bookingColumns).from(s.bookings).where(and(eq(s.bookings.userId, userId), eq(s.bookings.idempotencyKey, key)));
  return row ?? null;
}

export async function findBooking(ex: Executor, id: string) {
  const [row] = await ex
    .select({ ...bookingColumns, ownerId: s.spaces.ownerId, spaceSlug: s.spaces.slug })
    .from(s.bookings)
    .innerJoin(s.spaces, eq(s.spaces.id, s.bookings.spaceId))
    .where(eq(s.bookings.id, id));
  return row ?? null;
}

export async function listForUser(ex: Executor, userId: string, limit: number, after?: { createdAt: string; id: string }) {
  return ex
    .select({
      ...bookingColumns,
      spaceSlug: s.spaces.slug,
      spaceNameEn: sql<string | null>`(select t.name from space_translations t where t.space_id = ${s.spaces.id} and t.locale = 'en')`,
      spaceNameAr: sql<string | null>`(select t.name from space_translations t where t.space_id = ${s.spaces.id} and t.locale = 'ar')`,
      timezone: s.spaces.timezone,
      roomNameEn: s.rooms.nameEn,
      roomNameAr: s.rooms.nameAr,
      roomType: s.rooms.type,
      reviewed: sql<boolean>`exists (select 1 from reviews r where r.booking_id = ${s.bookings.id})`,
    })
    .from(s.bookings)
    .innerJoin(s.spaces, eq(s.spaces.id, s.bookings.spaceId))
    .innerJoin(s.rooms, eq(s.rooms.id, s.bookings.roomId))
    .where(
      and(
        eq(s.bookings.userId, userId),
        after ? sql`(${s.bookings.createdAt}, ${s.bookings.id}) < (${new Date(after.createdAt)}, ${after.id})` : undefined,
      ),
    )
    .orderBy(desc(s.bookings.createdAt), desc(s.bookings.id))
    .limit(limit + 1);
}

/** Changes the status only if it still has the value the caller saw, so two people cannot both decide. */
export async function changeStatus(
  ex: Executor,
  id: string,
  from: (typeof s.bookingStatusEnum.enumValues)[number][],
  to: (typeof s.bookingStatusEnum.enumValues)[number],
  extra: Partial<typeof s.bookings.$inferInsert> = {},
) {
  const [row] = await ex
    .update(s.bookings)
    .set({ status: to, updatedAt: new Date(), ...extra })
    .where(and(eq(s.bookings.id, id), inArray(s.bookings.status, from)))
    .returning(bookingColumns);
  return row ?? null;
}

export const deactivateOccupancy = (ex: Executor, bookingId: string) => ex.update(s.occupancy).set({ active: false }).where(eq(s.occupancy.bookingId, bookingId));


export async function idForToken(ex: Executor, token: string) {
  const [row] = await ex.select({ id: s.bookings.id }).from(s.bookings).where(eq(s.bookings.publicToken, token));
  return row?.id ?? null;
}
