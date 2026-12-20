import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminStats } from "@/features/admin/service";
import { createBooking } from "@/features/bookings/service";
import { at, dayFromNow, makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
});
afterAll(async () => {
  await f.cleanup();
});

describe("admin numbers", () => {
  it("is for admins only, and looks like a missing page to everyone else", async () => {
    await expect(adminStats({ user: f.users.owner })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(adminStats({ user: f.users.member })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("gives 14 days ending today, totals, and counts a new booking today", async () => {
    const before = await adminStats({ user: f.users.admin });
    expect(before.days).toHaveLength(14);
    const dates = before.days.map((d) => d.date as string);
    expect([...dates].sort()).toEqual(dates);

    await createBooking({ user: f.users.member, body: { spaceSlug: f.slug, roomId: f.lounge.id, startsAt: at(dayFromNow(3), 9), endsAt: at(dayFromNow(3), 11), seats: 1, unit: "hour" } });
    const after = await adminStats({ user: f.users.admin });
    // Other test files book at the same time, so only "more than before" is certain.
    expect(after.days.at(-1)!.bookings as number).toBeGreaterThan(before.days.at(-1)!.bookings as number);
    expect(after.totals).toMatchObject({ users: expect.any(Number), approvedSpaces: expect.any(Number) });
    expect(after.topSpaces.length).toBeLessThanOrEqual(5);
    expect(after.topSpaces.map((s) => s.slug)).toContain(f.slug);
  });
});
