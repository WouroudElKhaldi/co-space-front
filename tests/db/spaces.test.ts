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

describe("photos", () => {
  beforeAll(async () => {
    const { db } = await import("@/db/client");
    const { sql } = await import("drizzle-orm");
    for (let i = 0; i < 3; i++) await db.execute(sql`insert into space_images (space_id, url, alt_en, alt_ar, sort_order) values (${f.spaceId}, ${`https://images.example/g${i}.jpg`}, ${`gallery ${i}`}, 'معرض', ${i})`);
    for (let i = 0; i < 3; i++) await db.execute(sql`insert into space_images (space_id, room_id, url, alt_en, alt_ar, sort_order) values (${f.spaceId}, ${f.lounge.id}, ${`https://images.example/l${i}.jpg`}, ${`lounge ${i}`}, 'صالة', ${i})`);
    await db.execute(sql`insert into space_images (space_id, room_id, url, sort_order) values (${f.spaceId}, ${f.meeting.id}, 'https://images.example/m0.jpg', 5)`);
  });

  it("returns every photo with the room it belongs to, the gallery first, with no small limit", async () => {
    const { listPhotos } = await import("@/features/spaces/service");
    const all = await listPhotos(f.slug, null, { limit: 200 });
    expect(all.items).toHaveLength(7);
    expect(all.items.slice(0, 3).every((p) => p.roomId === null && p.roomNameEn === null)).toBe(true);
    expect(all.items.slice(3).map((p) => p.roomNameEn)).toEqual(["Lounge", "Lounge", "Lounge", "Meeting"]);
    expect(all.items[3]).toMatchObject({ roomType: "shared_lounge", altEn: "lounge 0", altAr: "صالة" });
    expect(all.nextCursor).toBeNull();
  });

  it("filters by room and pages through the rest", async () => {
    const { listPhotos } = await import("@/features/spaces/service");
    expect((await listPhotos(f.slug, null, { limit: 50, roomId: f.lounge.id })).items).toHaveLength(3);
    const first = await listPhotos(f.slug, null, { limit: 3 });
    const second = await listPhotos(f.slug, null, { limit: 3, cursor: first.nextCursor! });
    const third = await listPhotos(f.slug, null, { limit: 3, cursor: second.nextCursor! });
    expect([...first.items, ...second.items, ...third.items].map((p) => p.id)).toHaveLength(7);
    expect(new Set([...first.items, ...second.items, ...third.items].map((p) => p.id)).size).toBe(7);
    expect(third.nextCursor).toBeNull();
  });

  it("does not show the photos of a space that is not approved", async () => {
    const { listPhotos } = await import("@/features/spaces/service");
    await expect(listPhotos(f.pendingSlug, null, { limit: 10 })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("puts up to 4 photos on each card of the list, gallery first", async () => {
    const { items } = await list();
    expect(items[0]!.photos).toHaveLength(4);
    expect(items[0]!.photos.map((p) => p.altEn)).toEqual(["gallery 0", "gallery 1", "gallery 2", "lounge 0"]);
    expect(items[0]!.cover).toEqual(items[0]!.photos[0]);
  });
});

describe("how busy today is", () => {
  it("gives each opening hour of today a busy value from 0 to 1, from bookings and closures", async () => {
    const { createBooking } = await import("@/features/bookings/service");
    const { createClosure } = await import("@/features/studio/service");
    const { at, dayFromNow } = await import("./fixtures");
    const day = dayFromNow(5);
    // "Now" is half past nine that morning, so the day being looked at is that day.
    const now = at(day, 9, 30);
    await createBooking({ user: f.users.member, now, body: { spaceSlug: f.slug, roomId: f.meeting.id, startsAt: at(day, 10), endsAt: at(day, 11), seats: 1, unit: "hour" } });
    await createBooking({ user: f.users.otherMember, now, body: { spaceSlug: f.slug, roomId: f.lounge.id, startsAt: at(day, 10), endsAt: at(day, 11), seats: 2, unit: "hour" } });
    await createClosure({ user: f.users.owner, slug: f.slug, now, body: { startsAt: at(day, 14), endsAt: at(day, 15) } });

    const { items } = await listSpaces({ limit: 20, locale: "en", city: f.tag }, now);
    const busy = Object.fromEntries(items[0]!.busyToday.map((h) => [h.hour, h.busy]));
    expect(items[0]!.busyToday.map((h) => h.hour)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    expect(busy[8]).toBe(0);
    expect(busy[10]).toBe(0.5); // 3 of the 6 places
    expect(busy[11]).toBe(0);
    expect(busy[14]).toBe(1); // everything closed
  });

  it("is empty for a space that is closed today", async () => {
    const { db } = await import("@/db/client");
    const { sql } = await import("drizzle-orm");
    const { items } = await listSpaces({ limit: 20, locale: "en", city: f.tag });
    expect(items[0]!.busyToday.length).toBeGreaterThan(0);
    await db.execute(sql`delete from opening_hours where space_id = ${f.spaceId}`);
    expect((await listSpaces({ limit: 20, locale: "en", city: f.tag })).items[0]!.busyToday).toEqual([]);
  });
});
