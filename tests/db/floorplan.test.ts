import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { createBooking, getBooking } from "@/features/bookings/service";
import { getAvailability } from "@/features/bookings/availability";
import { saveFloorBody, type SaveFloorBody } from "@/features/floorplan/schema";
import { deleteFloor, getStudioFloors, saveFloor } from "@/features/floorplan/service";
import { at, dayFromNow, makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeEach(async () => {
  f = await makeFixture();
});
afterEach(async () => {
  await db.execute(sql`delete from amenities where slug like ${`${f.tag}-%`}`);
  await f.cleanup();
});

type Floor = Awaited<ReturnType<typeof getStudioFloors>>["items"][number];
const load = async (user = f.users.owner): Promise<Floor> => (await getStudioFloors(user, f.slug)).items[0]!;

/** What the editor would send back for a floor it loaded, with the changes applied. */
const toBody = (floor: Floor, change: (body: SaveFloorBody) => void = () => {}): SaveFloorBody => {
  const body = {
    version: floor.version,
    nameEn: floor.nameEn,
    nameAr: floor.nameAr,
    level: floor.level,
    sortOrder: floor.sortOrder,
    widthM: floor.widthM,
    depthM: floor.depthM,
    fixtures: floor.fixtures as SaveFloorBody["fixtures"],
    rooms: floor.rooms.map((r) => ({
      id: r.id,
      type: r.type,
      nameEn: r.nameEn,
      nameAr: r.nameAr,
      x: r.x,
      y: r.y,
      width: r.width,
      depth: r.depth,
      capacity: r.capacity,
      bookingUnit: r.bookingUnit,
      bookingMode: r.bookingMode,
      active: r.active,
      amenities: r.amenities,
      rates: r.rates.map(({ unit, priceCents }) => ({ unit, priceCents })),
    })),
  } satisfies SaveFloorBody;
  change(body);
  return body;
};
const save = (floor: Floor, change?: (body: SaveFloorBody) => void, user = f.users.owner, floorId: string | null = floor.id) =>
  saveFloor({ user, slug: f.slug, floorId, body: toBody(floor, change) });
const roomOf = (floor: Floor, id: string) => floor.rooms.find((r) => r.id === id)!;
const book = (roomId: string, day: number, seats = 1, user = f.users.member) =>
  createBooking({ user, body: { spaceSlug: f.slug, roomId, startsAt: at(dayFromNow(day), 9), endsAt: at(dayFromNow(day), 10), seats, unit: "hour" } });

describe("reading the plan", () => {
  it("returns a floor that can be sent straight back to save, and saving it again changes nothing", async () => {
    // Seats made by the editor always have a place; the fixture's raw rows do not, so give them one.
    await db.execute(sql`update resources set x = 1.5, y = 1.5 where room_id = ${f.lounge.id}`);
    const floor = await load();
    const echoed = saveFloorBody.parse(JSON.parse(JSON.stringify(floor)));
    expect(echoed.rooms.find((r) => r.id === f.lounge.id)!.seats).toHaveLength(4);
    const first = await saveFloor({ user: f.users.owner, slug: f.slug, floorId: floor.id, body: echoed });
    expect(first.floor.version).toBe(2);
    const again = await load();
    expect(again.rooms.map((r) => [r.id, r.x, r.y, r.width, r.depth, r.capacity, r.seats.map((s) => [s.id, s.name, s.x, s.y])])).toEqual(
      floor.rooms.map((r) => [r.id, r.x, r.y, r.width, r.depth, r.capacity, r.seats.map((s) => [s.id, s.name, s.x, s.y])]),
    );
    await expect(saveFloor({ user: f.users.owner, slug: f.slug, floorId: floor.id, body: echoed })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("shows the owner every floor with rooms, seats, prices and the version", async () => {
    const floor = await load();
    expect(floor.version).toBe(1);
    expect(floor.rooms.map((r) => r.nameEn).sort()).toEqual(["Hall", "Lounge", "Meeting"]);
    expect(roomOf(floor, f.lounge.id).seats).toHaveLength(4);
    expect(roomOf(floor, f.lounge.id).rates.map((r) => r.unit).sort()).toEqual(["day", "hour"]);
  });

  it("is closed to everyone but the owner and an admin, and looks like a missing space", async () => {
    for (const user of [f.users.member, f.users.otherOwner]) {
      await expect(getStudioFloors(user, f.slug)).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    await expect(getStudioFloors(f.users.admin, f.slug)).resolves.toBeDefined();
    await expect(getStudioFloors(f.users.owner, f.pendingSlug)).resolves.toEqual({ items: [] });
  });
});

describe("saving a floor", () => {
  it("raises the version, and refuses a save made from an old copy", async () => {
    const floor = await load();
    const saved = await save(floor, (b) => (b.nameEn = "Ground"));
    expect(saved.floor).toMatchObject({ nameEn: "Ground", version: 2 });
    await expect(save(floor, (b) => (b.nameEn = "Stale"))).rejects.toMatchObject({ code: "CONFLICT", details: { currentVersion: 2 } });
    expect((await load()).nameEn).toBe("Ground");
  });

  it("two saves from the same version at once: exactly one wins", async () => {
    const floor = await load();
    const results = await Promise.allSettled([save(floor, (b) => (b.nameEn = "A")), save(floor, (b) => (b.nameEn = "B"))]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason.code).toBe("CONFLICT");
  });

  it("adds a room with its price, amenities and one bookable place, and a seat room gets seats in a grid", async () => {
    await db.execute(sql`insert into amenities (slug, name_en, name_ar) values (${`${f.tag}-screen`}, 'Screen', 'شاشة')`);
    const floor = await load();
    const saved = await save(floor, (b) => {
      b.rooms.push({ type: "zoom_pod", nameEn: "Pod", nameAr: "كبينة", x: 0, y: 6, width: 3, depth: 3, capacity: 1, bookingUnit: "whole", active: true, amenities: [`${f.tag}-screen`], rates: [{ unit: "hour", priceCents: 700 }] });
      b.rooms.push({ type: "open_area", nameEn: "Desks", nameAr: "مكاتب", x: 6, y: 6, width: 6, depth: 4, capacity: 6, bookingUnit: "seat", active: true, amenities: [], rates: [{ unit: "hour", priceCents: 300 }] });
    });
    const pod = saved.floor.rooms.find((r) => r.nameEn === "Pod")!;
    expect(pod).toMatchObject({ amenities: [`${f.tag}-screen`], rates: [expect.objectContaining({ unit: "hour", priceCents: 700 })] });
    // A whole room has one place, but it is not a seat the editor shows.
    expect(pod.seats).toEqual([]);
    expect(Number((await db.execute(sql`select count(*) n from resources where room_id = ${pod.id} and active`)).rows[0]!.n)).toBe(1);
    const desks = saved.floor.rooms.find((r) => r.nameEn === "Desks")!;
    expect(desks.seats).toHaveLength(6);
    expect(desks.seats.every((s) => s.x! >= 6 && s.x! <= 12 && s.y! >= 6 && s.y! <= 10)).toBe(true);
    // The new room can be booked at once.
    await expect(book(pod.id, 3)).resolves.toMatchObject({ status: "confirmed", priceCents: 700 });
  });

  it("refuses rooms outside the floor, rooms on top of each other, and sizes off the 0.25 m grid", async () => {
    const floor = await load();
    await expect(save(floor, (b) => (b.rooms[0]!.x = 18))).rejects.toMatchObject({ code: "VALIDATION", details: { problems: [expect.objectContaining({ code: "room_outside_floor" })] } });
    await expect(save(floor, (b) => (b.rooms[1]!.x = 2))).rejects.toMatchObject({ code: "VALIDATION", details: { problems: [expect.objectContaining({ code: "rooms_overlap" })] } });
    const bad = toBody(floor, (b) => (b.rooms[0]!.width = 4.3));
    expect(saveFloorBody.safeParse(bad).success).toBe(false);
    expect(saveFloorBody.safeParse(toBody(floor, (b) => { b.rooms[0]!.type = "solo_room"; b.rooms[0]!.capacity = 2; })).success).toBe(false);
    expect((await load()).version).toBe(1);
  });

  it("refuses an unknown amenity and a duplicate level, and never half-saves", async () => {
    const floor = await load();
    await expect(save(floor, (b) => (b.rooms[0]!.amenities = ["no-such-thing"]))).rejects.toMatchObject({ code: "VALIDATION" });
    const second = await saveFloor({ user: f.users.owner, slug: f.slug, floorId: null, body: toBody(floor, (b) => { b.level = 1; b.rooms = []; delete b.version; }) });
    expect(second.floor.version).toBe(1);
    await expect(save(second.floor, (b) => (b.level = 0), f.users.owner, second.floor.id)).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await load()).version).toBe(1);
  });

  it("only the owner or an admin can save", async () => {
    const floor = await load();
    for (const user of [f.users.member, f.users.otherOwner]) {
      await expect(save(floor, undefined, user)).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    await expect(save(floor, undefined, f.users.admin)).resolves.toBeDefined();
  });
});

describe("seats follow the capacity", () => {
  it("adds seats when the capacity goes up and removes unused ones when it goes down", async () => {
    let floor = await load();
    floor = (await save(floor, (b) => (b.rooms.find((r) => r.id === f.lounge.id)!.capacity = 6))).floor;
    expect(roomOf(floor, f.lounge.id).seats.filter((s) => s.active)).toHaveLength(6);
    floor = (await save(floor, (b) => (b.rooms.find((r) => r.id === f.lounge.id)!.capacity = 2))).floor;
    expect(roomOf(floor, f.lounge.id).seats).toHaveLength(2);
  });

  it("keeps a seat that has a booking and removes the others first", async () => {
    const booking = await book(f.lounge.id, 4, 1);
    const seatId = (await db.execute(sql`select resource_id from occupancy where booking_id = ${booking.id}`)).rows[0]!.resource_id as string;
    const floor = await load();
    const saved = await save(floor, (b) => (b.rooms.find((r) => r.id === f.lounge.id)!.capacity = 1));
    const seats = roomOf(saved.floor, f.lounge.id).seats;
    expect(seats.map((s) => s.id)).toEqual([seatId]);
    expect(saved.affectedBookings).toEqual([]);
    expect(await getBooking(f.users.member, booking.id)).toMatchObject({ status: "confirmed" });
  });

  it("hides a seat with a future booking instead of deleting it, and tells the owner which booking", async () => {
    const booking = await book(f.lounge.id, 4, 1);
    const seatId = (await db.execute(sql`select resource_id from occupancy where booking_id = ${booking.id}`)).rows[0]!.resource_id as string;
    const floor = await load();
    const others = roomOf(floor, f.lounge.id).seats.filter((s) => s.id !== seatId).slice(0, 2);
    const room = roomOf(floor, f.lounge.id);
    const saved = await save(floor, (b) => {
      const r = b.rooms.find((x) => x.id === room.id)!;
      r.capacity = 2;
      r.seats = others.map((s) => ({ id: s.id, name: s.name, x: room.x + 1, y: room.y + 1, rotation: 0, zone: null }));
    });
    // The seat is kept for the booking but no longer shown to the editor.
    expect(roomOf(saved.floor, room.id).seats.find((s) => s.id === seatId)).toBeUndefined();
    expect((await db.execute(sql`select active from resources where id = ${seatId}`)).rows[0]).toMatchObject({ active: false });
    expect(saved.affectedBookings).toEqual([expect.objectContaining({ id: booking.id, memberName: "member" })]);
    expect(await getBooking(f.users.member, booking.id)).toMatchObject({ status: "confirmed" });
  });

  it("refuses a seat list that does not match the capacity or leaves the room", async () => {
    const floor = await load();
    const room = roomOf(floor, f.lounge.id);
    await expect(save(floor, (b) => (b.rooms.find((r) => r.id === room.id)!.seats = [{ name: "Seat 1", x: room.x + 1, y: room.y + 1, rotation: 0 }]))).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      save(floor, (b) => {
        const r = b.rooms.find((x) => x.id === room.id)!;
        r.seats = room.seats.map((s) => ({ id: s.id, name: s.name, x: 99, y: 0, rotation: 0 }));
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });
  });
});

describe("removing rooms", () => {
  it("deletes a room that never had a booking", async () => {
    const floor = await load();
    const saved = await save(floor, (b) => (b.rooms = b.rooms.filter((r) => r.id !== f.hall.id)));
    expect(saved.removedRooms).toEqual([expect.objectContaining({ id: f.hall.id, outcome: "deleted" })]);
    expect(saved.floor.rooms.map((r) => r.id)).not.toContain(f.hall.id);
  });

  it("never deletes a room that has bookings: it is hidden, the owner is told which bookings, and the bookings stay", async () => {
    const future = await book(f.meeting.id, 5);
    const floor = await load();
    const saved = await save(floor, (b) => (b.rooms = b.rooms.filter((r) => r.id !== f.meeting.id)));
    expect(saved.removedRooms).toEqual([expect.objectContaining({ id: f.meeting.id, outcome: "deactivated" })]);
    expect(saved.affectedBookings).toEqual([expect.objectContaining({ id: future.id, roomNameEn: "Meeting", status: "confirmed" })]);
    expect(roomOf(saved.floor, f.meeting.id)).toMatchObject({ active: false });
    expect(await getBooking(f.users.member, future.id)).toMatchObject({ status: "confirmed" });
    // The public can no longer see or book it.
    await expect(book(f.meeting.id, 6)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getAvailability({ slug: f.slug, roomId: f.meeting.id, query: { date: dayFromNow(6), seats: 1 }, viewer: null })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("deactivating a room by switching it off works the same way", async () => {
    const future = await book(f.meeting.id, 5);
    const saved = await save(await load(), (b) => (b.rooms.find((r) => r.id === f.meeting.id)!.active = false));
    expect(saved.affectedBookings.map((x) => x.id)).toEqual([future.id]);
  });

  it("a room with only a cancelled or past booking is still kept, with nothing affected", async () => {
    const past = await book(f.meeting.id, 5);
    await db.execute(sql`update bookings set status = 'cancelled' where id = ${past.id}`);
    const saved = await save(await load(), (b) => (b.rooms = b.rooms.filter((r) => r.id !== f.meeting.id)));
    expect(saved.removedRooms[0]).toMatchObject({ outcome: "deactivated" });
    expect(saved.affectedBookings).toEqual([]);
  });

  it("will not switch a room with bookings between seats and a whole room", async () => {
    await book(f.lounge.id, 5);
    await expect(save(await load(), (b) => (b.rooms.find((r) => r.id === f.lounge.id)!.bookingUnit = "whole"))).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("a booking arriving while the room is being removed never leaves a broken state", async () => {
    const floor = await load();
    const results = await Promise.allSettled([book(f.meeting.id, 7), save(floor, (b) => (b.rooms = b.rooms.filter((r) => r.id !== f.meeting.id)))]);
    for (const r of results) {
      if (r.status === "rejected") expect(["NOT_FOUND", "CONFLICT"]).toContain(r.reason.code);
    }
    const { rows } = await db.execute(sql`select count(*)::int as n from rooms where id = ${f.meeting.id}`);
    const bookings = await db.execute(sql`select count(*)::int as n from bookings where room_id = ${f.meeting.id}`);
    // If a booking exists, its room still exists.
    if ((bookings.rows[0] as { n: number }).n > 0) expect((rows[0] as { n: number }).n).toBe(1);
  });
});

describe("deleting a floor", () => {
  it("deletes an empty or unused floor, and refuses one with bookings", async () => {
    const floor = await load();
    const second = await saveFloor({ user: f.users.owner, slug: f.slug, floorId: null, body: toBody(floor, (b) => { b.level = 1; b.rooms = []; delete b.version; }) });
    await expect(deleteFloor({ user: f.users.owner, slug: f.slug, floorId: second.floor.id })).resolves.toEqual({ deleted: true });
    await book(f.meeting.id, 5);
    await expect(deleteFloor({ user: f.users.owner, slug: f.slug, floorId: floor.id })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(deleteFloor({ user: f.users.otherOwner, slug: f.slug, floorId: floor.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
