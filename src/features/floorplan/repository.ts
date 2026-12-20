import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db/client";
import * as s from "@/db/schema";

// Database queries only. The service decides what is allowed.

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Executor = typeof db | Tx;

export const spaceAccess = async (ex: Executor, slug: string) => {
  const [row] = await ex.select({ id: s.spaces.id, ownerId: s.spaces.ownerId, status: s.spaces.status }).from(s.spaces).where(eq(s.spaces.slug, slug));
  return row ?? null;
};

export const floorColumns = {
  id: s.floors.id,
  spaceId: s.floors.spaceId,
  nameEn: s.floors.nameEn,
  nameAr: s.floors.nameAr,
  level: s.floors.level,
  sortOrder: s.floors.sortOrder,
  version: s.floors.version,
  widthM: s.floors.widthM,
  depthM: s.floors.depthM,
  fixtures: s.floors.fixtures,
};

/** Locks the floor row, so two saves of the same floor never run at once. */
export const lockFloor = async (tx: Tx, floorId: string, spaceId: string) => {
  const [row] = await tx.select(floorColumns).from(s.floors).where(and(eq(s.floors.id, floorId), eq(s.floors.spaceId, spaceId))).for("update");
  return row ?? null;
};

export const roomsOfFloor = (ex: Executor, floorId: string) => ex.select().from(s.rooms).where(eq(s.rooms.floorId, floorId)).orderBy(asc(s.rooms.id));

/** Locks the rooms, in a fixed order, so a save and a booking of the same room never interleave. */
export const lockRooms = (tx: Tx, floorId: string) => tx.select({ id: s.rooms.id }).from(s.rooms).where(eq(s.rooms.floorId, floorId)).orderBy(asc(s.rooms.id)).for("update");

export type RoomBookingRow = {
  roomId: string;
  bookingId: string;
  status: "held" | "confirmed" | "declined" | "expired" | "cancelled";
  startsAt: Date;
  endsAt: Date;
  memberName: string;
  roomNameEn: string;
};

/** Every booking of these rooms, any status, with who made it. */
export const bookingsOfRooms = (ex: Executor, roomIds: string[]): Promise<RoomBookingRow[]> =>
  roomIds.length === 0
    ? Promise.resolve([])
    : ex
        .select({ roomId: s.bookings.roomId, bookingId: s.bookings.id, status: s.bookings.status, startsAt: s.bookings.startsAt, endsAt: s.bookings.endsAt, memberName: s.user.name, roomNameEn: s.rooms.nameEn })
        .from(s.bookings)
        .innerJoin(s.user, eq(s.user.id, s.bookings.userId))
        .innerJoin(s.rooms, eq(s.rooms.id, s.bookings.roomId))
        .where(inArray(s.bookings.roomId, roomIds));

export const resourcesOfRoom = (ex: Executor, roomId: string) => ex.select().from(s.resources).where(eq(s.resources.roomId, roomId));

/** For each resource of a room: the bookings (any status) that took it. */
export const resourceBookings = (ex: Executor, roomId: string) =>
  ex
    .select({
      resourceId: s.occupancy.resourceId,
      bookingId: s.bookings.id,
      status: s.bookings.status,
      startsAt: s.bookings.startsAt,
      endsAt: s.bookings.endsAt,
      memberName: s.user.name,
      roomNameEn: s.rooms.nameEn,
      roomId: s.rooms.id,
    })
    .from(s.occupancy)
    .innerJoin(s.resources, eq(s.resources.id, s.occupancy.resourceId))
    .innerJoin(s.bookings, eq(s.bookings.id, s.occupancy.bookingId))
    .innerJoin(s.user, eq(s.user.id, s.bookings.userId))
    .innerJoin(s.rooms, eq(s.rooms.id, s.bookings.roomId))
    .where(and(eq(s.resources.roomId, roomId), isNotNull(s.occupancy.bookingId)));

export const amenityIds = (ex: Executor, slugs: string[]) =>
  slugs.length === 0 ? Promise.resolve([]) : ex.select({ id: s.amenities.id, slug: s.amenities.slug }).from(s.amenities).where(inArray(s.amenities.slug, slugs));

/** The whole floor as the studio shows it: inactive rooms and seats included. */
export async function studioFloors(ex: Executor, spaceId: string, onlyFloorId?: string) {
  const floors = await ex
    .select(floorColumns)
    .from(s.floors)
    .where(and(eq(s.floors.spaceId, spaceId), onlyFloorId ? eq(s.floors.id, onlyFloorId) : undefined))
    .orderBy(asc(s.floors.sortOrder), asc(s.floors.level));
  const floorIds = floors.map((f) => f.id);
  if (floorIds.length === 0) return [];
  const rooms = await ex.select().from(s.rooms).where(inArray(s.rooms.floorId, floorIds)).orderBy(asc(s.rooms.nameEn));
  const roomIds = rooms.map((r) => r.id);
  const [resources, amenityRows, rates] = roomIds.length
    ? await Promise.all([
        ex.select().from(s.resources).where(inArray(s.resources.roomId, roomIds)).orderBy(asc(s.resources.name)),
        ex.select({ roomId: s.roomAmenities.roomId, slug: s.amenities.slug }).from(s.roomAmenities).innerJoin(s.amenities, eq(s.amenities.id, s.roomAmenities.amenityId)).where(inArray(s.roomAmenities.roomId, roomIds)),
        ex.select({ roomId: s.rates.roomId, unit: s.rates.unit, priceCents: s.rates.priceCents, currency: s.rates.currency }).from(s.rates).where(inArray(s.rates.roomId, roomIds)),
      ])
    : [[], [], []];
  return floors.map((floor) => ({
    ...floor,
    rooms: rooms
      .filter((r) => r.floorId === floor.id)
      .map(({ floorId: _f, ...room }) => ({
        ...room,
        amenities: amenityRows.filter((a) => a.roomId === room.id).map((a) => a.slug),
        rates: rates.filter((r) => r.roomId === room.id).map(({ roomId: _r, ...r }) => r),
        // Only the seats in use: a seat that was deactivated is history, and the editor must not send it back.
        seats: room.bookingUnit === "whole" ? [] : resources.filter((r) => r.roomId === room.id && r.active).map(({ roomId: _r, ...r }) => r),
      })),
  }));
}

