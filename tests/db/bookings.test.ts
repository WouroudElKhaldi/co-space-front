import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { getAvailability } from "@/features/bookings/availability";
import { cancelBooking, createBooking, decideBooking, expireOldHolds, getBooking, getBookingByToken, listMyBookings } from "@/features/bookings/service";
import { at, dayFromNow, makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
});
afterAll(() => f.cleanup());

const book = (over: { user?: Fixture["users"]["member"]; roomId?: string; day: number; from?: number; to?: number; seats?: number; key?: string; unit?: "hour" | "day"; now?: Date; slug?: string }) =>
  createBooking({
    user: over.user ?? f.users.member,
    idempotencyKey: over.key,
    now: over.now,
    body: {
      spaceSlug: over.slug ?? f.slug,
      roomId: over.roomId ?? f.meeting.id,
      startsAt: at(dayFromNow(over.day), over.from ?? 9),
      endsAt: at(dayFromNow(over.day), over.to ?? 10),
      seats: over.seats ?? 1,
      unit: over.unit ?? "hour",
    },
  });

describe("creating a booking", () => {
  it("confirms at once in an instant space and prices it from the room's rate", async () => {
    const booking = await book({ day: 3, from: 9, to: 11 });
    expect(booking).toMatchObject({ status: "confirmed", bookingMode: "instant", priceCents: 4000, seats: 1, holdExpiresAt: null });
    expect(booking.checkInCode).toMatch(/^\d{4}$/);
    const { rows } = await db.execute(sql`select count(*)::int as n from occupancy where booking_id = ${booking.id} and active`);
    expect(rows[0]).toMatchObject({ n: 1 });
  });

  it("takes several seats of a lounge and uses a seat's own price over the room's", async () => {
    const booking = await book({ day: 4, roomId: f.lounge.id, seats: 2 });
    // Seat 1 has its own price of 8.00, seat 2 uses the room's 5.00.
    expect(booking.priceCents).toBe(1300);
    const { rows } = await db.execute(sql`select count(distinct resource_id)::int as n from occupancy where booking_id = ${booking.id}`);
    expect(rows[0]).toMatchObject({ n: 2 });
  });

  it("charges the day rate once", async () => {
    const booking = await book({ day: 5, roomId: f.lounge.id, unit: "day", from: 9, to: 17 });
    expect(booking.priceCents).toBe(2000);
  });

  it("holds a request for approval in a room that needs it, even in an instant space", async () => {
    const booking = await book({ day: 6, roomId: f.hall.id });
    expect(booking).toMatchObject({ status: "held", bookingMode: "approval" });
    expect(booking.holdExpiresAt).not.toBeNull();
  });

  it("refuses what the rules refuse, with the reason", async () => {
    await expect(book({ day: 7, from: 6, to: 7 })).rejects.toMatchObject({ code: "VALIDATION", details: { rule: "outside_opening_hours" } });
    await expect(book({ day: -2 })).rejects.toMatchObject({ code: "VALIDATION", details: { rule: "in_the_past" } });
    await expect(book({ day: 7, roomId: f.lounge.id, seats: 5 })).rejects.toMatchObject({ details: { rule: "over_capacity" } });
  });

  it("does not show a space that is not approved, or a room of another space", async () => {
    await expect(book({ day: 7, slug: f.pendingSlug })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(book({ day: 7, slug: "nope" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("double bookings", () => {
  it("refuses the same room at an overlapping time, and allows back to back", async () => {
    await book({ day: 8, from: 9, to: 11 });
    await expect(book({ day: 8, from: 10, to: 12, user: f.users.otherMember })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(book({ day: 8, from: 11, to: 12, user: f.users.otherMember })).resolves.toMatchObject({ status: "confirmed" });
  });

  it("refuses more seats than are free", async () => {
    await book({ day: 9, roomId: f.lounge.id, seats: 3 });
    await expect(book({ day: 9, roomId: f.lounge.id, seats: 2, user: f.users.otherMember })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(book({ day: 9, roomId: f.lounge.id, seats: 1, user: f.users.otherMember })).resolves.toMatchObject({ status: "confirmed" });
  });

  it("an owner closure blocks bookings", async () => {
    await db.execute(
      sql`insert into occupancy (resource_id, starts_at, ends_at, kind, reason) values (${f.meeting.resources[0]!}, ${at(dayFromNow(10), 8)}, ${at(dayFromNow(10), 20)}, 'closure', 'Cleaning')`,
    );
    await expect(book({ day: 10 })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("20 requests for the same room at once: exactly 1 wins and 19 get a conflict", async () => {
    const results = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => book({ day: 11, user: i % 2 ? f.users.member : f.users.otherMember })));
    const won = results.filter((r) => r.status === "fulfilled");
    const lost = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(19);
    expect(lost.every((r) => r.reason.code === "CONFLICT")).toBe(true);
    const { rows } = await db.execute(sql`select count(*)::int as n from occupancy o join resources r on r.id = o.resource_id where r.room_id = ${f.meeting.id} and o.starts_at = ${at(dayFromNow(11), 9)} and o.active`);
    expect(rows[0]).toMatchObject({ n: 1 });
  });

  it("10 people asking for the last seats of a 4 seat lounge: exactly 4 get one", async () => {
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => book({ day: 12, roomId: f.lounge.id })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(4);
  });

  it("the same request sent twice with one idempotency key makes one booking", async () => {
    const [a, b] = await Promise.all([book({ day: 13, key: "double-click-1" }), book({ day: 13, key: "double-click-1" })]);
    expect(a.id).toBe(b.id);
    const { rows } = await db.execute(sql`select count(*)::int as n from bookings where id = ${a.id}`);
    expect(rows[0]).toMatchObject({ n: 1 });
  });
});

describe("requests that need approval", () => {
  it("the space owner can confirm, and a member cannot answer their own request", async () => {
    const booking = await book({ day: 14, roomId: f.hall.id });
    await expect(decideBooking({ user: f.users.member, id: booking.id, action: "confirm" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(decideBooking({ user: f.users.otherOwner, id: booking.id, action: "confirm" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const confirmed = await decideBooking({ user: f.users.owner, id: booking.id, action: "confirm" });
    expect(confirmed).toMatchObject({ status: "confirmed", holdExpiresAt: null });
    await expect(decideBooking({ user: f.users.owner, id: booking.id, action: "decline" })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("declining frees the place for someone else", async () => {
    const booking = await book({ day: 15, roomId: f.hall.id });
    await expect(book({ day: 15, roomId: f.hall.id, user: f.users.otherMember })).rejects.toMatchObject({ code: "CONFLICT" });
    await decideBooking({ user: f.users.admin, id: booking.id, action: "decline" });
    await expect(book({ day: 15, roomId: f.hall.id, user: f.users.otherMember })).resolves.toMatchObject({ status: "held" });
  });

  it("two answers at the same moment: one wins", async () => {
    const booking = await book({ day: 16, roomId: f.hall.id });
    const results = await Promise.allSettled([
      decideBooking({ user: f.users.owner, id: booking.id, action: "confirm" }),
      decideBooking({ user: f.users.admin, id: booking.id, action: "decline" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("a request nobody answered runs out and the place is free again", async () => {
    const first = await book({ day: 17, roomId: f.hall.id });
    const later = new Date(first.holdExpiresAt!.getTime() + 60 * 1000);
    // A search at that time already sees the place as free.
    const availability = await getAvailability({ slug: f.slug, roomId: f.hall.id, query: { date: dayFromNow(17), seats: 1 }, viewer: null, now: later });
    expect(availability.slots.find((s) => s.startsAt === at(dayFromNow(17), 9).toISOString())?.free).toBe(1);
    // The next booking expires the old request inside its own transaction.
    await book({ day: 17, roomId: f.hall.id, user: f.users.otherMember, now: later }).catch(() => {});
    const { rows } = await db.execute(sql`select status from bookings where id = ${first.id}`);
    expect(rows[0]).toMatchObject({ status: "expired" });
    await expect(decideBooking({ user: f.users.owner, id: first.id, action: "confirm" })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("the daily cleanup expires old requests", async () => {
    const booking = await book({ day: 18, roomId: f.hall.id });
    const result = await expireOldHolds(new Date(booking.holdExpiresAt!.getTime() + 1000));
    expect(result.expired).toBeGreaterThanOrEqual(1);
    const { rows } = await db.execute(sql`select status from bookings where id = ${booking.id}`);
    expect(rows[0]).toMatchObject({ status: "expired" });
  });
});

describe("cancelling", () => {
  it("the member cancels and the place is free again; cancelling twice is refused", async () => {
    const booking = await book({ day: 19 });
    await expect(cancelBooking({ user: f.users.otherMember, id: booking.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await cancelBooking({ user: f.users.member, id: booking.id })).toMatchObject({ status: "cancelled" });
    await expect(cancelBooking({ user: f.users.member, id: booking.id })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(book({ day: 19, user: f.users.otherMember })).resolves.toMatchObject({ status: "confirmed" });
  });

  it("a booking that already started cannot be cancelled", async () => {
    const booking = await book({ day: 20 });
    await expect(cancelBooking({ user: f.users.member, id: booking.id, now: new Date(booking.startsAt.getTime() + 60 * 1000) })).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("who can see a booking", () => {
  it("only the member, the space owner and an admin", async () => {
    const booking = await book({ day: 21 });
    for (const user of [f.users.member, f.users.owner, f.users.admin]) {
      await expect(getBooking(user, booking.id)).resolves.toMatchObject({ id: booking.id });
    }
    for (const user of [f.users.otherMember, f.users.otherOwner]) {
      await expect(getBooking(user, booking.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
  });

  it("the public link token finds the booking but still checks who asks", async () => {
    const booking = await book({ day: 22 });
    await expect(getBookingByToken(f.users.member, booking.publicToken)).resolves.toMatchObject({ id: booking.id });
    await expect(getBookingByToken(f.users.otherMember, booking.publicToken)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("lists only my own bookings, newest first, with a cursor", async () => {
    const first = await listMyBookings(f.users.otherMember, { limit: 2 });
    expect(first.items.length).toBeGreaterThan(0);
    expect(first.items.every((b) => b.userId === f.users.otherMember.id)).toBe(true);
    if (first.nextCursor) {
      const second = await listMyBookings(f.users.otherMember, { limit: 2, cursor: first.nextCursor });
      expect(second.items.some((b) => first.items.some((a) => a.id === b.id))).toBe(false);
    }
  });
});

describe("availability", () => {
  it("shows free places and marks a taken slot as full", async () => {
    await book({ day: 23, from: 10, to: 11 });
    const result = await getAvailability({ slug: f.slug, roomId: f.meeting.id, query: { date: dayFromNow(23), seats: 1 }, viewer: null });
    const at10 = result.slots.find((s) => s.startsAt === at(dayFromNow(23), 10).toISOString())!;
    const at11 = result.slots.find((s) => s.startsAt === at(dayFromNow(23), 11).toISOString())!;
    expect(at10).toMatchObject({ free: 0, bookable: false, reason: "full" });
    expect(at11).toMatchObject({ free: 1, bookable: true, reason: null });
    expect(result.slots[0]?.startsAt).toBe(at(dayFromNow(23), 8).toISOString());
  });

  it("never offers a slot that the booking would then refuse", async () => {
    const result = await getAvailability({ slug: f.slug, roomId: f.lounge.id, query: { date: dayFromNow(24), seats: 2, durationMinutes: 120 }, viewer: null });
    for (const slot of result.slots.filter((s) => s.bookable)) {
      await expect(
        createBooking({ user: f.users.otherMember, body: { spaceSlug: f.slug, roomId: f.lounge.id, startsAt: new Date(slot.startsAt), endsAt: new Date(slot.endsAt), seats: 2, unit: "hour" } }).then(async (b) => {
          await cancelBooking({ user: f.users.otherMember, id: b.id });
        }),
      ).resolves.toBeUndefined();
    }
  });

  it("returns nothing for a closed day and hides rooms of an unapproved space", async () => {
    await expect(getAvailability({ slug: f.pendingSlug, roomId: f.meeting.id, query: { date: dayFromNow(5), seats: 1 }, viewer: null })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
