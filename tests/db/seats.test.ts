import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { getSeats } from "@/features/bookings/availability";
import { createBookingBody } from "@/features/bookings/schema";
import { createBooking, quoteBooking } from "@/features/bookings/service";
import { createClosure } from "@/features/studio/service";
import { at, dayFromNow, makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
});
afterAll(() => f.cleanup());

const day = (n: number) => dayFromNow(n);
const body = (n: number, over: Record<string, unknown> = {}) =>
  createBookingBody.parse({ spaceSlug: f.slug, roomId: f.lounge.id, startsAt: at(day(n), 9), endsAt: at(day(n), 10), seats: 1, ...over });
const seatsAt = (n: number, hour = 9) => getSeats({ slug: f.slug, roomId: f.lounge.id, startsAt: at(day(n), hour), endsAt: at(day(n), hour + 1), viewer: null });

describe("picking exact seats", () => {
  it("books the seats asked for, not the first free ones", async () => {
    const [, b, c] = f.lounge.resources;
    const booking = await createBooking({ user: f.users.member, body: body(3, { seats: 2, resourceIds: [c!, b!] }) });
    expect(booking.seats).toBe(2);
    const taken = (await db.execute(sql`select resource_id from occupancy where booking_id = ${booking.id}`)).rows.map((r) => r.resource_id).sort();
    expect(taken).toEqual([b, c].sort());
    const seats = await seatsAt(3);
    expect(seats.seats.map((s) => [s.name, s.free])).toEqual([["Seat 1", true], ["Seat 2", false], ["Seat 3", false], ["Seat 4", true]]);
  });

  it("answers 409 when a seat is taken, and nothing is booked", async () => {
    const [, b] = f.lounge.resources;
    await expect(createBooking({ user: f.users.otherMember, body: body(3, { resourceIds: [b!] }) })).rejects.toMatchObject({ code: "CONFLICT" });
    const next = await createBooking({ user: f.users.otherMember, body: body(3, { resourceIds: [f.lounge.resources[0]!] }) });
    expect(next.seats).toBe(1);
  });

  it("answers 400 for a seat of another room, and for a seat list that does not match", async () => {
    await expect(createBooking({ user: f.users.member, body: body(4, { resourceIds: [f.meeting.resources[0]!] }) })).rejects.toMatchObject({ code: "VALIDATION" });
    expect(createBookingBody.safeParse({ ...body(4), seats: 2, resourceIds: [f.lounge.resources[0]!] }).success).toBe(false);
    expect(createBookingBody.safeParse({ ...body(4), seats: 2, resourceIds: [f.lounge.resources[0]!, f.lounge.resources[0]!] }).success).toBe(false);
    expect(createBookingBody.safeParse({ ...body(4), resourceIds: ["nope"] }).success).toBe(false);
  });

  it("does not let seats be picked in a room that is booked as a whole", async () => {
    await expect(createBooking({ user: f.users.member, body: body(4, { roomId: f.meeting.id, resourceIds: [f.meeting.resources[0]!] }) })).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("lets only one of two people racing for the same seat win", async () => {
    const seat = f.lounge.resources[3]!;
    const results = await Promise.allSettled([
      createBooking({ user: f.users.member, body: body(5, { resourceIds: [seat] }) }),
      createBooking({ user: f.users.otherMember, body: body(5, { resourceIds: [seat] }) }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ code: "CONFLICT" });
  });

  it("prices the seats picked, each at its own rate", async () => {
    const dear = await quoteBooking({ body: body(6, { resourceIds: [f.lounge.resources[0]!] }) });
    const cheap = await quoteBooking({ body: body(6, { resourceIds: [f.lounge.resources[1]!] }) });
    expect([dear.priceCents, cheap.priceCents]).toEqual([800, 500]);
    expect(dear.bookable).toBe(true);
  });

  it("says in the quote when a picked seat is taken", async () => {
    const quote = await quoteBooking({ body: body(3, { resourceIds: [f.lounge.resources[1]!] }) });
    expect(quote).toMatchObject({ bookable: false, issue: { rule: "full" } });
    await expect(quoteBooking({ body: body(3, { resourceIds: [f.meeting.resources[0]!] }) })).rejects.toMatchObject({ code: "VALIDATION" });
  });
});

describe("seats for a time range", () => {
  it("keeps the seats in number order, also past ten", async () => {
    for (const n of [10, 11]) await db.execute(sql`insert into resources (room_id, name) values (${f.lounge.id}, ${`Seat ${n}`})`);
    expect((await seatsAt(7)).seats.map((s) => s.name)).toEqual(["Seat 1", "Seat 2", "Seat 3", "Seat 4", "Seat 10", "Seat 11"]);
    await db.execute(sql`delete from resources where room_id = ${f.lounge.id} and name in ('Seat 10', 'Seat 11')`);
  });

  it("shows a seat as taken for an overlap, free just after, and gives the seat's place on the plan", async () => {
    const seat = f.lounge.resources[2]!;
    await createBooking({ user: f.users.member, body: body(8, { startsAt: at(day(8), 10), endsAt: at(day(8), 12), resourceIds: [seat] }) });
    const during = await getSeats({ slug: f.slug, roomId: f.lounge.id, startsAt: at(day(8), 11), endsAt: at(day(8), 13), viewer: null });
    expect(during.seats.filter((s) => !s.free).map((s) => s.id)).toEqual([seat]);
    expect(during.seats[0]).toHaveProperty("rotation");
    const after = await getSeats({ slug: f.slug, roomId: f.lounge.id, startsAt: at(day(8), 12), endsAt: at(day(8), 13), viewer: null });
    expect(after.seats.every((s) => s.free)).toBe(true);
  });

  it("shows every seat taken while the owner has closed the room or an event holds it", async () => {
    await createClosure({ user: f.users.owner, slug: f.slug, body: { roomId: f.lounge.id, startsAt: at(day(9), 8), endsAt: at(day(9), 20) } });
    expect((await seatsAt(9)).seats.every((s) => !s.free)).toBe(true);

    const { createEvent } = await import("@/features/events/service");
    await createEvent({ user: f.users.owner, spaceSlug: f.slug, body: { title: "Night", description: "", startsAt: at(day(10), 18), endsAt: at(day(10), 20), capacity: 3, roomId: f.lounge.id } });
    expect((await seatsAt(10, 18)).seats.every((s) => !s.free)).toBe(true);
    expect((await seatsAt(10, 20)).seats.every((s) => s.free)).toBe(true);
  });

  it("says when the time itself is not bookable, and hides a space that is not approved", async () => {
    const closed = await getSeats({ slug: f.slug, roomId: f.lounge.id, startsAt: at(day(11), 3), endsAt: at(day(11), 4), viewer: null });
    expect(closed).toMatchObject({ bookable: false });
    expect(closed.reason).toBeTruthy();
    await expect(getSeats({ slug: f.slug, roomId: f.lounge.id, startsAt: at(day(11), 10), endsAt: at(day(11), 9), viewer: null })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(getSeats({ slug: f.pendingSlug, roomId: f.lounge.id, startsAt: at(day(11), 9), endsAt: at(day(11), 10), viewer: null })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
