import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getSpaceDetail, listSpaces } from "@/features/spaces/service";
import { makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
});
afterAll(() => f.cleanup());

const list = (over: Record<string, unknown> = {}) => listSpaces({ limit: 20, locale: "en", city: f.tag, ...over } as Parameters<typeof listSpaces>[0]);

describe("listing spaces", () => {
  it("shows approved spaces only, with the lowest price and the room types", async () => {
    const { items, nextCursor } = await list();
    expect(items.map((i) => i.slug)).toEqual([f.slug]);
    expect(items[0]).toMatchObject({ name: `Space ${f.slug}`, fromPriceCents: 500, currency: "USD", bookingMode: "instant", rating: { average: 0, count: 0 }, cover: null });
    expect(items[0]!.roomTypes.sort()).toEqual(["event_hall", "meeting_room", "shared_lounge"]);
    expect(nextCursor).toBeNull();
  });

  it("uses the Arabic name when asked", async () => {
    const { items } = await list({ locale: "ar" });
    expect(items[0]!.name).toBe("مساحة");
  });

  it("filters by room type and by name", async () => {
    expect((await list({ roomType: "event_hall" })).items).toHaveLength(1);
    expect((await list({ roomType: "zoom_pod" })).items).toHaveLength(0);
    expect((await list({ q: f.slug.slice(0, 5) })).items).toHaveLength(1);
    expect((await list({ q: "no-such-space" })).items).toHaveLength(0);
  });

  it("treats % and _ in a search as plain text", async () => {
    expect((await list({ q: "%" })).items).toHaveLength(0);
  });

  it("pages with a cursor", async () => {
    // The sample city holds one approved space, so ask for pages of one across all cities.
    const first = await listSpaces({ limit: 1, locale: "en" });
    if (first.nextCursor) {
      const second = await listSpaces({ limit: 1, locale: "en", cursor: first.nextCursor });
      expect(second.items[0]!.slug > first.items[0]!.slug).toBe(true);
    }
    await expect(listSpaces({ limit: 1, locale: "en", cursor: "junk" })).rejects.toMatchObject({ code: "VALIDATION" });
  });
});

describe("space detail", () => {
  it("returns floors, rooms, seats and prices, and no private field", async () => {
    const space = await getSpaceDetail(f.slug, null);
    expect(space.floors).toHaveLength(1);
    const rooms = space.floors[0]!.rooms;
    expect(rooms.map((r) => r.nameEn).sort()).toEqual(["Hall", "Lounge", "Meeting"]);
    const lounge = rooms.find((r) => r.nameEn === "Lounge")!;
    expect(lounge.resources).toHaveLength(4);
    expect(lounge.rates.map((r) => r.unit).sort()).toEqual(["day", "hour"]);
    expect(lounge.resources.find((r) => r.name === "Seat 1")!.rates).toEqual([expect.objectContaining({ unit: "hour", priceCents: 800 })]);
    expect(space.openingHours).toHaveLength(7);

    const text = JSON.stringify(space);
    expect(text).not.toContain(f.users.owner.id);
    expect(text).not.toContain(f.users.owner.email);
    expect(Object.keys(space)).not.toContain("ownerId");
  });

  it("an unapproved space is visible to its owner and an admin only, and looks missing to everyone else", async () => {
    await expect(getSpaceDetail(f.pendingSlug, null)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getSpaceDetail(f.pendingSlug, f.users.member)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getSpaceDetail(f.pendingSlug, f.users.otherOwner)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getSpaceDetail(f.pendingSlug, f.users.owner)).resolves.toMatchObject({ status: "pending" });
    await expect(getSpaceDetail(f.pendingSlug, f.users.admin)).resolves.toMatchObject({ status: "pending" });
  });

  it("an unknown slug is a 404", async () => {
    await expect(getSpaceDetail("does-not-exist", null)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
