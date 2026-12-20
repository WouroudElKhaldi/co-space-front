import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { constraintName, isUniqueViolation } from "@/db/errors";
import * as s from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { conflict, invalid, notFound } from "@/lib/errors";
import type { SessionUser } from "@/lib/http";
import { checkFloorPlan } from "@/features/spaces/floor-plan";
import { canManageSpace } from "@/features/spaces/policy";
import { centre, seatGrid } from "./layout";
import * as repo from "./repository";
import type { RoomInput, SaveFloorBody } from "./schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type AffectedBooking = { id: string; roomId: string; roomNameEn: string; status: string; startsAt: Date; endsAt: Date; memberName: string };
export type RemovedRoom = { id: string; nameEn: string; outcome: "deleted" | "deactivated" };

const isFuture = (b: { status: string; endsAt: Date }, now: Date) => (b.status === "held" || b.status === "confirmed") && b.endsAt > now;

/** "Seat 10" sorts after "Seat 9". */
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "en", { numeric: true });

async function manageableSpace(user: SessionUser, slug: string) {
  const space = await repo.spaceAccess(db, slug);
  // A space you may not manage looks exactly like one that does not exist.
  if (!space || !canManageSpace(user, space)) throw notFound("Space not found");
  return space;
}

export async function getStudioFloors(user: SessionUser, slug: string) {
  const space = await manageableSpace(user, slug);
  return { items: await repo.studioFloors(db, space.id) };
}

function checkBody(body: SaveFloorBody) {
  const problems = checkFloorPlan({
    floor: { widthM: body.widthM, depthM: body.depthM },
    rooms: body.rooms.filter((r) => r.active).map((r, i) => ({ id: r.id ?? `new-${i}`, x: r.x, y: r.y, width: r.width, depth: r.depth })),
    fixtures: body.fixtures,
  });
  if (problems.length) throw invalid("The floor plan has problems", { problems });
  for (const room of body.rooms) {
    if (!room.seats || room.bookingUnit !== "seat") continue;
    if (room.active && room.seats.length !== room.capacity) throw invalid(`${room.nameEn}: the number of seats must equal the capacity`);
    for (const seat of room.seats) {
      if (seat.x < room.x || seat.y < room.y || seat.x > room.x + room.width || seat.y > room.y + room.depth) {
        throw invalid(`${room.nameEn}: seat ${seat.name} is outside the room`);
      }
    }
  }
  const ids = body.rooms.flatMap((r) => (r.id ? [r.id] : []));
  if (new Set(ids).size !== ids.length) throw invalid("A room appears twice");
}

/** Saves a whole floor in one transaction: the floor, its rooms, their seats, prices and amenities. */
export async function saveFloor(input: { user: SessionUser; slug: string; floorId: string | null; body: SaveFloorBody; now?: Date }) {
  const now = input.now ?? new Date();
  const { body } = input;
  const space = await manageableSpace(input.user, input.slug);
  checkBody(body);

  const slugs = [...new Set(body.rooms.flatMap((r) => r.amenities))];
  const known = await repo.amenityIds(db, slugs);
  const unknown = slugs.filter((slug) => !known.some((k) => k.slug === slug));
  if (unknown.length) throw invalid(`Unknown amenities: ${unknown.join(", ")}`);
  const amenityId = new Map(known.map((k) => [k.slug, k.id]));

  try {
    const result = await db.transaction(async (tx) => {
      const affected = new Map<string, AffectedBooking>();
      const note = (rows: NoteRow[]) => {
        for (const b of rows.filter((x) => isFuture(x, now))) {
          affected.set(b.bookingId, { id: b.bookingId, roomId: b.roomId, roomNameEn: b.roomNameEn, status: b.status, startsAt: b.startsAt, endsAt: b.endsAt, memberName: b.memberName });
        }
      };

      let floorId: string;
      const floorFields = { nameEn: body.nameEn, nameAr: body.nameAr, level: body.level, sortOrder: body.sortOrder, widthM: body.widthM, depthM: body.depthM, fixtures: body.fixtures };
      if (input.floorId) {
        const floor = await repo.lockFloor(tx, input.floorId, space.id);
        if (!floor) throw notFound("Floor not found");
        if (body.version === undefined) throw invalid("version is required to change a floor");
        // A save made from an old copy of the floor is refused, so nobody overwrites someone else's change.
        if (floor.version !== body.version) throw conflict("This floor was changed since you opened it. Reload it and try again.", { currentVersion: floor.version });
        await tx.update(s.floors).set({ ...floorFields, version: floor.version + 1 }).where(eq(s.floors.id, floor.id));
        floorId = floor.id;
      } else {
        const [created] = await tx.insert(s.floors).values({ spaceId: space.id, ...floorFields }).returning({ id: s.floors.id });
        floorId = created!.id;
      }

      await repo.lockRooms(tx, floorId);
      const existing = await repo.roomsOfFloor(tx, floorId);
      const existingById = new Map(existing.map((r) => [r.id, r]));
      for (const r of body.rooms) if (r.id && !existingById.has(r.id)) throw invalid("A room does not belong to this floor");
      const bookings = await repo.bookingsOfRooms(tx, existing.map((r) => r.id));
      const bookingsOf = (roomId: string) => bookings.filter((b) => b.roomId === roomId);

      const kept = new Set<string>();
      for (const r of body.rooms) {
        const before = r.id ? existingById.get(r.id)! : null;
        const fields = {
          type: r.type,
          nameEn: r.nameEn,
          nameAr: r.nameAr,
          x: r.x,
          y: r.y,
          width: r.width,
          depth: r.depth,
          capacity: r.capacity,
          bookingUnit: r.bookingUnit,
          bookingMode: r.bookingMode ?? null,
          active: r.active,
        };
        let roomId: string;
        if (before) {
          if (before.bookingUnit !== r.bookingUnit && bookingsOf(before.id).length > 0) {
            throw conflict(`${before.nameEn} has bookings, so it cannot change between seats and a whole room`);
          }
          if (before.active && !r.active) note(bookingsOf(before.id));
          await tx.update(s.rooms).set(fields).where(eq(s.rooms.id, before.id));
          roomId = before.id;
        } else {
          const [created] = await tx.insert(s.rooms).values({ floorId, ...fields }).returning({ id: s.rooms.id });
          roomId = created!.id;
        }
        kept.add(roomId);

        await tx.delete(s.roomAmenities).where(eq(s.roomAmenities.roomId, roomId));
        if (r.amenities.length) await tx.insert(s.roomAmenities).values(r.amenities.map((slug) => ({ roomId, amenityId: amenityId.get(slug)! })));
        await tx.delete(s.rates).where(eq(s.rates.roomId, roomId));
        if (r.rates.length) await tx.insert(s.rates).values(r.rates.map((rate) => ({ roomId, unit: rate.unit, priceCents: rate.priceCents })));

        if (r.active) {
          const boxChanged = !before || before.x !== r.x || before.y !== r.y || before.width !== r.width || before.depth !== r.depth;
          const unitChanged = !!before && before.bookingUnit !== r.bookingUnit;
          await syncResources(tx, { roomId, room: r, isNew: !before, boxChanged, unitChanged, now, note });
        }
      }

      const removed: RemovedRoom[] = [];
      for (const room of existing.filter((e) => !kept.has(e.id))) {
        const own = bookingsOf(room.id);
        if (own.length === 0) {
          await tx.delete(s.rooms).where(eq(s.rooms.id, room.id));
          removed.push({ id: room.id, nameEn: room.nameEn, outcome: "deleted" });
        } else {
          // A room that ever had a booking is never deleted: it keeps its history and only stops taking new bookings.
          if (room.active) note(own);
          await tx.update(s.rooms).set({ active: false }).where(eq(s.rooms.id, room.id));
          removed.push({ id: room.id, nameEn: room.nameEn, outcome: "deactivated" });
        }
      }

      await writeAudit(tx, { actorId: input.user.id, action: input.floorId ? "floor.saved" : "floor.created", entity: "floor", entityId: floorId, data: { rooms: body.rooms.length, removed: removed.length, affected: affected.size } });
      return { floorId, removed, affected: [...affected.values()] };
    });

    const [floor] = await repo.studioFloors(db, space.id, result.floorId);
    return { floor: floor!, removedRooms: result.removed, affectedBookings: result.affected };
  } catch (error) {
    if (isUniqueViolation(error)) {
      const name = constraintName(error);
      if (name === "floors_space_level") throw conflict("This space already has a floor at that level");
      if (name === "resources_room_name") throw conflict("Two seats in one room have the same name");
    }
    throw error;
  }
}

/** Keeps a room's seats in line with what the owner asked for. */
type NoteRow = { bookingId: string; roomId: string; roomNameEn: string; status: string; startsAt: Date; endsAt: Date; memberName: string };
type SyncArgs = { roomId: string; room: RoomInput; isNew: boolean; boxChanged: boolean; unitChanged: boolean; now: Date; note: (rows: NoteRow[]) => void };

async function syncResources(tx: Tx, a: SyncArgs) {
  const { roomId, room, now } = a;
  const box = { x: room.x, y: room.y, width: room.width, depth: room.depth };
  const existing = (await repo.resourcesOfRoom(tx, roomId)).sort(byName);
  const taken = await repo.resourceBookings(tx, roomId);
  const everBooked = (id: string) => taken.some((t) => t.resourceId === id);
  const futureOn = (id: string) => taken.filter((t) => t.resourceId === id && isFuture(t, now));

  // A seat that ever took a booking is kept (hidden); any other is deleted.
  const retire = async (res: (typeof existing)[number]) => {
    if (everBooked(res.id)) {
      a.note(taken.filter((t) => t.resourceId === res.id));
      if (res.active) await tx.update(s.resources).set({ active: false }).where(eq(s.resources.id, res.id));
    } else {
      await tx.delete(s.resources).where(eq(s.resources.id, res.id));
    }
  };

  if (room.bookingUnit === "whole") {
    if (a.unitChanged) {
      // Only possible when the room never had a booking, so its old seats can go.
      await tx.delete(s.resources).where(eq(s.resources.roomId, roomId));
      await tx.insert(s.resources).values({ roomId, name: room.nameEn, ...centre(box) });
      return;
    }
    const [first, ...rest] = existing.filter((r) => r.active);
    if (first) await tx.update(s.resources).set({ name: room.nameEn, ...centre(box) }).where(eq(s.resources.id, first.id));
    else await tx.insert(s.resources).values({ roomId, name: room.nameEn, ...centre(box) });
    for (const extra of rest) await retire(extra);
    return;
  }

  if (a.unitChanged) {
    await tx.delete(s.resources).where(eq(s.resources.roomId, roomId));
    existing.length = 0;
  }
  const active = existing.filter((r) => r.active);

  if (room.seats) {
    const given = room.seats;
    const ids = new Set(existing.map((r) => r.id));
    for (const seat of given) if (seat.id && !ids.has(seat.id)) throw invalid("A seat does not belong to this room");
    for (const seat of given) {
      const values = { name: seat.name, x: seat.x, y: seat.y, rotation: seat.rotation, zone: seat.zone ?? null, active: true };
      if (seat.id) await tx.update(s.resources).set(values).where(eq(s.resources.id, seat.id));
      else await tx.insert(s.resources).values({ roomId, ...values });
    }
    const keepIds = new Set(given.flatMap((g) => (g.id ? [g.id] : [])));
    for (const res of active.filter((r) => !keepIds.has(r.id))) await retire(res);
    return;
  }

  // No seats given: the number of active seats follows the capacity.
  let toRetire: typeof active = [];
  let kept = active;
  if (active.length > room.capacity) {
    // Seats without a future booking go first.
    const order = [...active].sort((x, y) => futureOn(x.id).length - futureOn(y.id).length || byName(y, x));
    toRetire = order.slice(0, active.length - room.capacity);
    kept = active.filter((r) => !toRetire.includes(r));
  }
  for (const res of toRetire) await retire(res);

  const used = new Set(existing.map((r) => r.name));
  const added: { name: string }[] = [];
  for (let n = 1; kept.length + added.length < room.capacity; n++) {
    const name = `Seat ${n}`;
    if (!used.has(name)) {
      added.push({ name });
      used.add(name);
    }
  }
  if (added.length) await tx.insert(s.resources).values(added.map((x) => ({ roomId, name: x.name, x: 0, y: 0 })));

  // The seats are laid out again when the room moved or changed size, or when seats came or went.
  if (a.isNew || a.boxChanged || added.length > 0 || toRetire.length > 0) {
    const fresh = (await tx.select().from(s.resources).where(and(eq(s.resources.roomId, roomId), eq(s.resources.active, true)))).sort(byName);
    const spots = seatGrid(box, fresh.length);
    for (const [i, res] of fresh.entries()) await tx.update(s.resources).set({ x: spots[i]!.x, y: spots[i]!.y }).where(eq(s.resources.id, res.id));
  }
}

export async function deleteFloor(input: { user: SessionUser; slug: string; floorId: string }) {
  const space = await manageableSpace(input.user, input.slug);
  return db.transaction(async (tx) => {
    const floor = await repo.lockFloor(tx, input.floorId, space.id);
    if (!floor) throw notFound("Floor not found");
    await repo.lockRooms(tx, floor.id);
    const rooms = await repo.roomsOfFloor(tx, floor.id);
    const bookings = await repo.bookingsOfRooms(tx, rooms.map((r) => r.id));
    if (bookings.length) {
      throw conflict("This floor has bookings, so it cannot be deleted. Remove its rooms to hide them instead.", {
        bookings: bookings.filter((b) => isFuture(b, new Date())).map((b) => ({ id: b.bookingId, roomNameEn: b.roomNameEn, startsAt: b.startsAt, endsAt: b.endsAt })),
      });
    }
    await tx.delete(s.floors).where(eq(s.floors.id, floor.id));
    await writeAudit(tx, { actorId: input.user.id, action: "floor.deleted", entity: "floor", entityId: floor.id });
    return { deleted: true };
  });
}
