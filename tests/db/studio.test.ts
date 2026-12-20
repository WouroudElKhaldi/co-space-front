import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { getAvailability } from "@/features/bookings/availability";
import { cancelBooking, createBooking } from "@/features/bookings/service";
import { createClosure, listClosures, listSpaceBookings, occupancyStats, removeClosure } from "@/features/studio/service";
import { addDays } from "@/lib/time";
import { at, dayFromNow, makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
});
afterAll(() => f.cleanup());

const book = (roomId: string, day: number, from = 9, to = 10, seats = 1, user = f.users.member) =>
  createBooking({ user, body: { spaceSlug: f.slug, roomId, startsAt: at(dayFromNow(day), from), endsAt: at(dayFromNow(day), to), seats, unit: "hour" } });
const close = (day: number, over: Partial<Parameters<typeof createClosure>[0]["body"]> = {}, user = f.users.owner) =>
  createClosure({ user, slug: f.slug, body: { startsAt: at(dayFromNow(day), 8), endsAt: at(dayFromNow(day), 20), ...over } });

describe("bookings of my space by day", () => {
  it("shows the owner every booking of the day with who made it, and filters by room and status", async () => {
    const a = await book(f.meeting.id, 3, 9, 10);
    const b = await book(f.lounge.id, 3, 11, 12, 2, f.users.otherMember);
    const cancelled = await book(f.meeting.id, 3, 14, 15);
    await cancelBooking({ user: f.users.member, id: cancelled.id });

    const day = await listSpaceBookings({ user: f.users.owner, slug: f.slug, query: { date: dayFromNow(3) } });
    expect(day.items.map((x) => x.id)).toEqual([a.id, b.id]);
    expect(day.items[1]).toMatchObject({ memberName: "other-member", memberEmail: expect.stringContaining("@fixture.test"), seats: 2, roomNameEn: "Lounge" });

    expect((await listSpaceBookings({ user: f.users.owner, slug: f.slug, query: { date: dayFromNow(3), roomId: f.lounge.id } })).items.map((x) => x.id)).toEqual([b.id]);
    expect((await listSpaceBookings({ user: f.users.admin, slug: f.slug, query: { date: dayFromNow(3), status: "cancelled" } })).items.map((x) => x.id)).toEqual([cancelled.id]);
    expect((await listSpaceBookings({ user: f.users.owner, slug: f.slug, query: { date: dayFromNow(4) } })).items).toEqual([]);
  });

  it("shows a range, and refuses a range that is too long", async () => {
    const range = await listSpaceBookings({ user: f.users.owner, slug: f.slug, query: { from: dayFromNow(2), to: dayFromNow(6) } });
    expect(range.items.length).toBeGreaterThanOrEqual(2);
    await expect(listSpaceBookings({ user: f.users.owner, slug: f.slug, query: { from: dayFromNow(0), to: dayFromNow(200) } })).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("shows a request nobody answered as expired, not as waiting", async () => {
    const held = await book(f.hall.id, 8);
    const later = new Date(held.holdExpiresAt!.getTime() + 60_000);
    const waiting = await listSpaceBookings({ user: f.users.owner, slug: f.slug, query: { date: dayFromNow(8) }, now: later });
    expect(waiting.items.map((x) => x.id)).not.toContain(held.id);
    const expired = await listSpaceBookings({ user: f.users.owner, slug: f.slug, query: { date: dayFromNow(8), status: "expired" }, now: later });
    expect(expired.items.map((x) => x.id)).toContain(held.id);
  });

  it("is closed to members and to other owners", async () => {
    for (const user of [f.users.member, f.users.otherOwner]) {
      await expect(listSpaceBookings({ user, slug: f.slug, query: { date: dayFromNow(3) } })).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
  });
});

describe("closures", () => {
  it("closing a room blocks it for everyone, and opening it again frees it", async () => {
    const closure = await close(10, { roomId: f.meeting.id, reason: "Painting" });
    expect(closure).toMatchObject({ rooms: 1, places: 1 });
    await expect(book(f.meeting.id, 10)).rejects.toMatchObject({ code: "CONFLICT" });
    const availability = await getAvailability({ slug: f.slug, roomId: f.meeting.id, query: { date: dayFromNow(10), seats: 1 }, viewer: null });
    expect(availability.slots.every((s) => !s.bookable)).toBe(true);
    // Other rooms are untouched.
    await expect(book(f.lounge.id, 10)).resolves.toMatchObject({ status: "confirmed" });

    const { items } = await listClosures({ user: f.users.owner, slug: f.slug, query: { from: dayFromNow(9), to: dayFromNow(12) } });
    expect(items).toEqual([expect.objectContaining({ groupId: closure.groupId, reason: "Painting", rooms: [{ id: f.meeting.id, nameEn: "Meeting" }] })]);

    expect(await removeClosure({ user: f.users.owner, slug: f.slug, groupId: closure.groupId })).toEqual({ removed: true });
    await expect(book(f.meeting.id, 10)).resolves.toMatchObject({ status: "confirmed" });
    await expect(removeClosure({ user: f.users.owner, slug: f.slug, groupId: closure.groupId })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("closing the whole space closes every room in one closure", async () => {
    const closure = await close(11);
    expect(closure).toMatchObject({ rooms: 3, places: 6 });
    for (const room of [f.lounge, f.meeting, f.hall]) await expect(book(room.id, 11)).rejects.toMatchObject({ code: "CONFLICT" });
    const { items } = await listClosures({ user: f.users.owner, slug: f.slug, query: { from: dayFromNow(11), to: dayFromNow(12) } });
    expect(items).toHaveLength(1);
    expect(items[0]!.rooms).toHaveLength(3);
  });

  it("refuses to close over a booking, tells the owner which one, and writes nothing", async () => {
    const booking = await book(f.meeting.id, 12, 10, 11);
    await expect(close(12, { roomId: f.meeting.id })).rejects.toMatchObject({
      code: "CONFLICT",
      details: { bookings: [expect.objectContaining({ id: booking.id, memberName: "member" })] },
    });
    const { rows } = await db.execute(sql`select count(*)::int as n from occupancy where kind = 'closure' and reason is null and starts_at = ${at(dayFromNow(12), 8)}`);
    expect(rows[0]).toMatchObject({ n: 0 });
    // Closing the hours around it is fine.
    await expect(close(12, { roomId: f.meeting.id, startsAt: at(dayFromNow(12), 12), endsAt: at(dayFromNow(12), 14) })).resolves.toBeDefined();
  });

  it("refuses a past or backwards range and a closure of someone else's space", async () => {
    await expect(close(-3)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(close(13, { endsAt: at(dayFromNow(13), 7) })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(close(13, {}, f.users.otherOwner)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(close(13, {}, f.users.member)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(close(13, { roomId: "00000000-0000-4000-8000-000000000000" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("a request nobody answered does not block a closure", async () => {
    const held = await book(f.hall.id, 14);
    const later = new Date(held.holdExpiresAt!.getTime() + 60_000);
    await expect(createClosure({ user: f.users.owner, slug: f.slug, now: later, body: { roomId: f.hall.id, startsAt: at(dayFromNow(14), 8), endsAt: at(dayFromNow(14), 20) } })).resolves.toBeDefined();
  });

  it("a closure and a booking for the same room at the same moment: exactly one wins", async () => {
    const results = await Promise.allSettled([close(15, { roomId: f.meeting.id, startsAt: at(dayFromNow(15), 9), endsAt: at(dayFromNow(15), 10) }), book(f.meeting.id, 15, 9, 10)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason.code).toBe("CONFLICT");
  });
});

describe("occupancy chart", () => {
  it("counts booked place-hours against the place-hours on offer, day by day", async () => {
    await book(f.lounge.id, 20, 9, 11, 2); // 2 seats for 2 hours = 4 place-hours
    await book(f.meeting.id, 20, 9, 10); // 1 place-hour
    const stats = await occupancyStats({ user: f.users.owner, slug: f.slug, query: { from: dayFromNow(19), to: addDays(dayFromNow(20), 2) } });
    expect(stats.places).toBe(6);
    expect(stats.days.map((d) => d.date)).toEqual([dayFromNow(19), dayFromNow(20), addDays(dayFromNow(20), 1)]);
    const day = stats.days[1]!;
    expect(day).toMatchObject({ bookedHours: 5, capacityHours: 72 });
    expect(day.occupancy).toBeCloseTo(5 / 72, 3);
    expect(stats.days[0]).toMatchObject({ bookedHours: 0, occupancy: 0 });
  });

  it("is closed to others", async () => {
    await expect(occupancyStats({ user: f.users.otherOwner, slug: f.slug, query: { from: dayFromNow(1), to: dayFromNow(2) } })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
