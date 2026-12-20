import { and, asc, eq, gt, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import * as s from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Executor = typeof db | Tx;

export const spaceForStudio = async (ex: Executor, slug: string) => {
  const [row] = await ex.select({ id: s.spaces.id, ownerId: s.spaces.ownerId, status: s.spaces.status, timezone: s.spaces.timezone }).from(s.spaces).where(eq(s.spaces.slug, slug));
  return row ?? null;
};

export const bookingsInRange = (ex: Executor, spaceId: string, from: Date, to: Date, f: { roomId?: string; statuses: ("held" | "confirmed" | "declined" | "expired" | "cancelled")[] }) =>
  ex
    .select({
      id: s.bookings.id,
      roomId: s.bookings.roomId,
      roomNameEn: s.rooms.nameEn,
      roomNameAr: s.rooms.nameAr,
      roomType: s.rooms.type,
      seats: s.bookings.seats,
      startsAt: s.bookings.startsAt,
      endsAt: s.bookings.endsAt,
      status: s.bookings.status,
      bookingMode: s.bookings.bookingMode,
      priceCents: s.bookings.priceCents,
      currency: s.bookings.currency,
      note: s.bookings.note,
      checkInCode: s.bookings.checkInCode,
      holdExpiresAt: s.bookings.holdExpiresAt,
      memberId: s.user.id,
      memberName: s.user.name,
      memberEmail: s.user.email,
      createdAt: s.bookings.createdAt,
    })
    .from(s.bookings)
    .innerJoin(s.rooms, eq(s.rooms.id, s.bookings.roomId))
    .innerJoin(s.user, eq(s.user.id, s.bookings.userId))
    .where(
      and(
        eq(s.bookings.spaceId, spaceId),
        lt(s.bookings.startsAt, to),
        gt(s.bookings.endsAt, from),
        inArray(s.bookings.status, f.statuses),
        f.roomId ? eq(s.bookings.roomId, f.roomId) : undefined,
      ),
    )
    .orderBy(asc(s.bookings.startsAt), asc(s.bookings.id));

/** The rooms of a space that can be closed, and their active seats. */
export const closableResources = (ex: Executor, spaceId: string, roomId?: string) =>
  ex
    .select({ resourceId: s.resources.id, roomId: s.rooms.id, roomNameEn: s.rooms.nameEn })
    .from(s.resources)
    .innerJoin(s.rooms, eq(s.rooms.id, s.resources.roomId))
    .innerJoin(s.floors, eq(s.floors.id, s.rooms.floorId))
    .where(and(eq(s.floors.spaceId, spaceId), eq(s.rooms.active, true), eq(s.resources.active, true), roomId ? eq(s.rooms.id, roomId) : undefined))
    .orderBy(asc(s.rooms.id), asc(s.resources.id));

export const lockRoomsById = (tx: Tx, roomIds: string[]) =>
  tx.select({ id: s.rooms.id }).from(s.rooms).where(inArray(s.rooms.id, roomIds)).orderBy(asc(s.rooms.id)).for("update");

/** Active bookings that overlap a range on these resources: what a closure would run into. */
export const clashingBookings = (ex: Executor, resourceIds: string[], from: Date, to: Date) =>
  ex
    .selectDistinct({
      id: s.bookings.id,
      roomNameEn: s.rooms.nameEn,
      status: s.bookings.status,
      startsAt: s.bookings.startsAt,
      endsAt: s.bookings.endsAt,
      memberName: s.user.name,
    })
    .from(s.occupancy)
    .innerJoin(s.bookings, eq(s.bookings.id, s.occupancy.bookingId))
    .innerJoin(s.rooms, eq(s.rooms.id, s.bookings.roomId))
    .innerJoin(s.user, eq(s.user.id, s.bookings.userId))
    .where(and(inArray(s.occupancy.resourceId, resourceIds), eq(s.occupancy.active, true), lt(s.occupancy.startsAt, to), gt(s.occupancy.endsAt, from)));

export const closureRows = (ex: Executor, spaceId: string, from: Date, to: Date) =>
  ex
    .select({
      groupId: s.occupancy.groupId,
      roomId: s.rooms.id,
      roomNameEn: s.rooms.nameEn,
      startsAt: s.occupancy.startsAt,
      endsAt: s.occupancy.endsAt,
      reason: s.occupancy.reason,
      createdAt: s.occupancy.createdAt,
    })
    .from(s.occupancy)
    .innerJoin(s.resources, eq(s.resources.id, s.occupancy.resourceId))
    .innerJoin(s.rooms, eq(s.rooms.id, s.resources.roomId))
    .innerJoin(s.floors, eq(s.floors.id, s.rooms.floorId))
    .where(and(eq(s.floors.spaceId, spaceId), eq(s.occupancy.kind, "closure"), eq(s.occupancy.active, true), isNotNull(s.occupancy.groupId), lt(s.occupancy.startsAt, to), gt(s.occupancy.endsAt, from)))
    .orderBy(asc(s.occupancy.startsAt));

export const closureGroupRooms = (ex: Executor, spaceId: string, groupId: string) =>
  ex
    .select({ id: s.occupancy.id, roomId: s.rooms.id })
    .from(s.occupancy)
    .innerJoin(s.resources, eq(s.resources.id, s.occupancy.resourceId))
    .innerJoin(s.rooms, eq(s.rooms.id, s.resources.roomId))
    .innerJoin(s.floors, eq(s.floors.id, s.rooms.floorId))
    .where(and(eq(s.floors.spaceId, spaceId), eq(s.occupancy.groupId, groupId), eq(s.occupancy.kind, "closure"), eq(s.occupancy.active, true)));

/** Booked place-hours need every active booking row in the range, clipped to each day by the caller. */
export const bookedRows = (ex: Executor, spaceId: string, from: Date, to: Date, now: Date) =>
  ex
    .select({ startsAt: s.occupancy.startsAt, endsAt: s.occupancy.endsAt })
    .from(s.occupancy)
    .innerJoin(s.bookings, eq(s.bookings.id, s.occupancy.bookingId))
    .where(
      and(
        eq(s.bookings.spaceId, spaceId),
        eq(s.occupancy.active, true),
        inArray(s.bookings.status, ["held", "confirmed"]),
        lt(s.occupancy.startsAt, to),
        gt(s.occupancy.endsAt, from),
        sql`not (${s.bookings.status} = 'held' and ${s.bookings.holdExpiresAt} <= ${now})`,
      ),
    );

export const activeResourceCount = async (ex: Executor, spaceId: string) => {
  const [row] = await ex
    .select({ n: sql<number>`count(*)::int` })
    .from(s.resources)
    .innerJoin(s.rooms, eq(s.rooms.id, s.resources.roomId))
    .innerJoin(s.floors, eq(s.floors.id, s.rooms.floorId))
    .where(and(eq(s.floors.spaceId, spaceId), eq(s.rooms.active, true), eq(s.resources.active, true)));
  return row!.n;
};

export const openingHours = (ex: Executor, spaceId: string) =>
  ex.select({ weekday: s.openingHours.weekday, opensAt: s.openingHours.opensAt, closesAt: s.openingHours.closesAt }).from(s.openingHours).where(eq(s.openingHours.spaceId, spaceId));
