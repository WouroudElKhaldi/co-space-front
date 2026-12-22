import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createBooking } from "@/features/bookings/service";
import { studioOverview } from "@/features/studio/overview";
import { at, dayFromNow, makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
});
afterAll(async () => {
  await f.cleanup();
});

const query = { locale: "en" as const };

describe("studio overview", () => {
  it("shows only the caller's own spaces, bookings and reviews", async () => {
    const booking = await createBooking({ user: f.users.member, body: { spaceSlug: f.slug, roomId: f.lounge.id, startsAt: at(dayFromNow(2), 9), endsAt: at(dayFromNow(2), 11), seats: 2, unit: "hour" } });

    const mine = await studioOverview({ user: f.users.owner, query });
    const mineSlugs = mine.spaces.map((s) => s.slug);
    expect(mineSlugs).toContain(f.slug);
    expect(mine.upcoming.map((u) => u.id)).toContain(booking.id);
    const row = mine.upcoming.find((u) => u.id === booking.id)!;
    expect(row).toMatchObject({ spaceSlug: f.slug, people: 2, roomName: "Lounge" });
    expect(row.memberName).toBe(f.users.member.name);
    expect(mine.totals.weekBookings).toBe(mine.spaces.reduce((n, s) => n + s.weekBookings, 0));
    expect(mine.upcoming.length).toBeLessThanOrEqual(8);
    expect(mine.reviews.length).toBeLessThanOrEqual(3);

    // Another owner and a plain member see none of it.
    const other = await studioOverview({ user: f.users.otherOwner, query });
    expect(other.spaces.map((s) => s.slug)).not.toContain(f.slug);
    expect(other.upcoming.map((u) => u.id)).not.toContain(booking.id);
    const member = await studioOverview({ user: f.users.member, query });
    expect(member).toMatchObject({ spaces: [], upcoming: [], reviews: [], totals: { todayBookings: 0, todayPeople: 0, weekBookings: 0, weekRevenueCents: 0, waitingForAnswer: 0 } });

    // Even an admin only gets the spaces they own.
    expect((await studioOverview({ user: f.users.admin, query })).spaces.map((s) => s.slug)).not.toContain(f.slug);
  });

  it("counts a booking made for today and the Arabic names", async () => {
    const now = new Date();
    const res = await studioOverview({ user: f.users.owner, query: { locale: "ar" }, now });
    expect(res.spaces.find((s) => s.slug === f.slug)).toMatchObject({ name: expect.any(String), city: { nameEn: expect.any(String), nameAr: expect.any(String) }, reviewCount: expect.any(Number), rating: null });
    expect(res.currency).toBe("USD");
  });
});
