import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createBooking, quoteBooking } from "@/features/bookings/service";
import { at, dayFromNow, makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
});
afterAll(() => f.cleanup());

const body = (over: Partial<Parameters<typeof quoteBooking>[0]["body"]> & { day?: number; from?: number; to?: number } = {}) => {
  const { day = 3, from = 9, to = 11, ...rest } = over;
  return { spaceSlug: f.slug, roomId: f.lounge.id, startsAt: at(dayFromNow(day), from), endsAt: at(dayFromNow(day), to), seats: 2, unit: "hour" as const, ...rest };
};

describe("price quote", () => {
  it("gives the price the booking will charge", async () => {
    const quote = await quoteBooking({ body: body() });
    expect(quote).toMatchObject({ bookable: true, issue: null, mode: "instant", priceCents: 2600, currency: "USD", seats: 2 });
    const booking = await createBooking({ user: f.users.member, body: body() });
    expect(booking.priceCents).toBe(quote.priceCents);
  });

  it("says why a booking would be refused, with the same rule codes", async () => {
    expect(await quoteBooking({ body: body({ from: 6, to: 7 }) })).toMatchObject({ bookable: false, issue: { rule: "outside_opening_hours" }, priceCents: null });
    expect(await quoteBooking({ body: body({ seats: 9 }) })).toMatchObject({ bookable: false, issue: { rule: "over_capacity" } });
  });

  it("says when the places are taken, and still shows the price", async () => {
    await createBooking({ user: f.users.member, body: body({ day: 4, seats: 3 }) });
    expect(await quoteBooking({ body: body({ day: 4, seats: 2 }) })).toMatchObject({ bookable: false, issue: { rule: "full" }, priceCents: expect.any(Number) });
    expect(await quoteBooking({ body: body({ day: 4, seats: 1 }) })).toMatchObject({ bookable: true });
  });

  it("uses the booking mode of the room, and the day rate", async () => {
    expect(await quoteBooking({ body: body({ roomId: f.hall.id, seats: 1 }) })).toMatchObject({ mode: "approval", priceCents: 20000 });
    expect(await quoteBooking({ body: body({ unit: "day", from: 9, to: 17 }) })).toMatchObject({ priceCents: 4000 });
    expect(await quoteBooking({ body: body({ roomId: f.meeting.id, seats: 1, unit: "day" }) })).toMatchObject({ bookable: false, issue: { rule: "no_price" } });
  });

  it("does not quote a room that is not there or a space that is not approved", async () => {
    await expect(quoteBooking({ body: body({ spaceSlug: f.pendingSlug }) })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(quoteBooking({ body: body({ roomId: "00000000-0000-4000-8000-000000000000" }) })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
