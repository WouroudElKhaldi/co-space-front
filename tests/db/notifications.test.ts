import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { createBooking, decideBooking } from "@/features/bookings/service";
import { listNotifications, markOneRead, markRead, readBody, unreadCount } from "@/features/notifications/service";
import { at, dayFromNow, makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
  // Five notifications for the member, a little apart in time, and one for someone else.
  for (let i = 0; i < 5; i++) {
    await db.execute(sql`insert into notifications (user_id, type, title, created_at) values (${f.users.member.id}, 'test', ${`n${i}`}, now() - ${i} * interval '1 minute')`);
  }
  await db.execute(sql`insert into notifications (user_id, type, title) values (${f.users.otherMember.id}, 'test', 'not yours')`);
});
afterAll(() => f.cleanup());

describe("notifications", () => {
  it("lists mine newest first with the unread count, and never shows anyone else's", async () => {
    const res = await listNotifications(f.users.member, { limit: 50 });
    expect(res.items.map((n) => n.title)).toEqual(["n0", "n1", "n2", "n3", "n4"]);
    expect(res.unreadCount).toBe(5);
    expect(res.items[0]).toMatchObject({ read: false, readAt: null, type: "test" });
    expect(res.items.some((n) => n.title === "not yours")).toBe(false);
  });

  it("pages with a cursor", async () => {
    const first = await listNotifications(f.users.member, { limit: 2 });
    const second = await listNotifications(f.users.member, { limit: 2, cursor: first.nextCursor! });
    const third = await listNotifications(f.users.member, { limit: 2, cursor: second.nextCursor! });
    expect([...first.items, ...second.items, ...third.items].map((n) => n.title)).toEqual(["n0", "n1", "n2", "n3", "n4"]);
    expect(third.nextCursor).toBeNull();
  });

  it("marks some as read, and marking again changes nothing", async () => {
    const [a, b] = (await listNotifications(f.users.member, { limit: 2 })).items;
    expect(await markRead(f.users.member, [a!.id, b!.id])).toEqual({ marked: 2, unreadCount: 3 });
    expect(await markRead(f.users.member, [a!.id])).toEqual({ marked: 0, unreadCount: 3 });
    const unread = await listNotifications(f.users.member, { limit: 50, unread: "true" });
    expect(unread.items.map((n) => n.title)).toEqual(["n2", "n3", "n4"]);
    expect((await listNotifications(f.users.member, { limit: 50 })).items[0]).toMatchObject({ read: true });
  });

  it("marks one, refuses someone else's, and cannot touch another person's by id list", async () => {
    const [mine] = (await listNotifications(f.users.member, { limit: 1, unread: "true" })).items;
    expect(await markOneRead(f.users.member, mine!.id)).toMatchObject({ marked: 1, unreadCount: 2 });
    await expect(markOneRead(f.users.otherMember, mine!.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const [theirs] = (await listNotifications(f.users.otherMember, { limit: 1 })).items;
    expect(await markRead(f.users.member, [theirs!.id])).toMatchObject({ marked: 0 });
    expect(await unreadCount(f.users.otherMember)).toBe(1);
  });

  it("marks everything read when no ids are given", async () => {
    expect(await markRead(f.users.member)).toEqual({ marked: 2, unreadCount: 0 });
  });

  it("refuses an empty or oversized id list", () => {
    expect(readBody.safeParse({ ids: [] }).success).toBe(false);
    expect(readBody.safeParse({ ids: ["nope"] }).success).toBe(false);
    expect(readBody.safeParse({ ids: Array.from({ length: 101 }, () => "00000000-0000-4000-8000-000000000000") }).success).toBe(false);
  });

  it("receives the notices that bookings make, for the owner", async () => {
    const day = dayFromNow(3);
    const booking = await createBooking({ user: f.users.member, body: { spaceSlug: f.slug, roomId: f.hall.id, startsAt: at(day, 10), endsAt: at(day, 11), seats: 1, unit: "hour" } });
    const res = await listNotifications(f.users.owner, { limit: 10 });
    expect(res.items.some((n) => n.type === "booking.requested" && (n.data as { bookingId?: string }).bookingId === booking.id)).toBe(true);
  });

  it("tells the person who asked when the owner answers, and not when it was confirmed at once", async () => {
    const day = dayFromNow(4);
    const asked = await createBooking({ user: f.users.otherMember, body: { spaceSlug: f.slug, roomId: f.hall.id, startsAt: at(day, 12), endsAt: at(day, 13), seats: 1, unit: "hour" } });
    await decideBooking({ user: f.users.owner, id: asked.id, action: "decline" });
    const mine = await listNotifications(f.users.otherMember, { limit: 20 });
    expect(mine.items.filter((n) => (n.data as { bookingId?: string }).bookingId === asked.id).map((n) => n.type)).toEqual(["booking.declined"]);
    const instant = await createBooking({ user: f.users.otherMember, body: { spaceSlug: f.slug, roomId: f.meeting.id, startsAt: at(day, 14), endsAt: at(day, 15), seats: 1, unit: "hour" } });
    expect((await listNotifications(f.users.otherMember, { limit: 20 })).items.some((n) => (n.data as { bookingId?: string }).bookingId === instant.id)).toBe(false);
  });
});
