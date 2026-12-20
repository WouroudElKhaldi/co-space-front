import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { outbox } from "@/lib/email";
import { createBooking, listMyBookings } from "@/features/bookings/service";
import { decideSpace, decisionBody, listSpacesForAdmin } from "@/features/approvals/service";
import { createSpaceBody, updateSpaceBody } from "@/features/listing/schema";
import { createSpace, mySpaces, resubmitSpace, updateSpace } from "@/features/listing/service";
import { getSpaceDetail, listSpaces } from "@/features/spaces/service";
import { canManageSpace } from "@/features/spaces/policy";
import type { SessionUser } from "@/lib/http";
import { at, dayFromNow, makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
let newbie: SessionUser;
beforeAll(async () => {
  f = await makeFixture();
  newbie = { id: `${f.tag}-newbie`, name: "Newbie", email: `${f.tag}-newbie@fixture.test`, role: "member", locale: "en" };
  await db.execute(sql`insert into "user" (id, name, email, email_verified, role) values (${newbie.id}, 'Newbie', ${newbie.email}, true, 'member')`);
});
afterAll(async () => {
  await db.execute(sql`delete from audit_log where actor_id like ${`${f.tag}-%`}`);
  await db.execute(sql`delete from spaces where owner_id = ${newbie.id}`);
  await f.cleanup();
});

const body = (over: Record<string, unknown> = {}) => createSpaceBody.parse({ citySlug: f.tag, name: `Loft ${f.tag}`, address: "Hamra", lat: 33.9, lng: 35.5, ...over });
const flush = () => new Promise((r) => setTimeout(r, 20));

describe("listing a space", () => {
  it("creates it as pending, with a clean address, both languages and opening hours, and only its owner sees it", async () => {
    const res = await createSpace({ user: newbie, body: body({ nameAr: "علّية", openingHours: [{ weekday: 1, opensAt: "08:00", closesAt: "18:00" }] }) });
    expect(res).toEqual({ slug: `loft-${f.tag}`, status: "pending" });
    await expect(getSpaceDetail(res.slug, null)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await getSpaceDetail(res.slug, newbie)).openingHours).toHaveLength(1);
    expect((await listSpaces({ limit: 50, locale: "en", city: f.tag })).items.map((i) => i.slug)).not.toContain(res.slug);
    expect((await mySpaces(newbie)).items[0]).toMatchObject({ slug: res.slug, status: "pending", name: `Loft ${f.tag}`, reviewNote: null });
  });

  it("gives a second space with the same name another address, and refuses an unknown city", async () => {
    const second = await createSpace({ user: newbie, body: body() });
    expect(second.slug).toMatch(new RegExp(`^loft-${f.tag}-[0-9a-f]{4}$`));
    await expect(createSpace({ user: newbie, body: body({ citySlug: "nowhere" }) })).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("stops at five spaces waiting", async () => {
    for (let i = 0; i < 3; i++) await createSpace({ user: newbie, body: body({ name: `More ${i}` }) });
    await expect(createSpace({ user: newbie, body: body({ name: "One too many" }) })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("checks the fields and ignores nothing unknown", () => {
    for (const bad of [{ name: "x" }, { lat: 120 }, { bookingMode: "free" }, { status: "approved" }, { ownerId: "x" }, { openingHours: [{ weekday: 9, opensAt: "08:00", closesAt: "09:00" }] }, { openingHours: [{ weekday: 1, opensAt: "10:00", closesAt: "09:00" }] }]) {
      expect(createSpaceBody.safeParse({ citySlug: "a", name: "Okay name", address: "Somewhere", lat: 1, lng: 1, ...bad }).success).toBe(false);
    }
  });

  it("lets the lister manage it before approval, but not anyone else", async () => {
    expect(canManageSpace(newbie, { ownerId: newbie.id })).toBe(true);
    expect(canManageSpace(f.users.member, { ownerId: newbie.id })).toBe(false);
    expect(canManageSpace(f.users.admin, { ownerId: newbie.id })).toBe(true);
  });

  it("changes the basics and the hours without touching what was left out", async () => {
    const slug = `loft-${f.tag}`;
    await updateSpace({ user: newbie, slug, body: updateSpaceBody.parse({ address: "Gemmayzeh", description: "Bright", holdMinutes: 120 }) });
    await updateSpace({ user: newbie, slug, body: updateSpaceBody.parse({ openingHours: [{ weekday: 2, opensAt: "09:00", closesAt: "17:00" }] }) });
    const detail = await getSpaceDetail(slug, newbie);
    expect(detail).toMatchObject({ address: "Gemmayzeh", translations: expect.anything() });
    expect(detail.openingHours).toEqual([{ weekday: 2, opensAt: "09:00:00", closesAt: "17:00:00" }]);
    const [row] = (await db.execute(sql`select t.description, s.hold_minutes, s.booking_mode from spaces s join space_translations t on t.space_id = s.id and t.locale = 'en' where s.slug = ${slug}`)).rows;
    expect(row).toMatchObject({ description: "Bright", hold_minutes: 120, booking_mode: "approval" });
    await expect(updateSpace({ user: f.users.member, slug, body: {} })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(updateSpaceBody.safeParse({ minBookingMinutes: 120, maxBookingMinutes: 60 }).success).toBe(false);
  });
});

describe("the admin's answer", () => {
  const slug = () => `loft-${f.tag}`;

  it("shows the waiting spaces to admins only, longest waiting first", async () => {
    const res = await listSpacesForAdmin({ user: f.users.admin, query: { status: "pending", limit: 50 } });
    expect(res.items.some((i) => i.slug === slug() && i.ownerEmail === newbie.email)).toBe(true);
    expect(res.waiting).toBeGreaterThanOrEqual(5);
    const times = res.items.map((i) => i.createdAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
    await expect(listSpacesForAdmin({ user: f.users.owner, query: { status: "pending", limit: 5 } })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(decideSpace({ user: f.users.owner, slug: slug(), body: { action: "approve" } })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("needs a reason to turn a space down, then lets the owner fix it and send it again", async () => {
    expect(decisionBody.safeParse({ action: "reject" }).success).toBe(false);
    expect(decisionBody.safeParse({ action: "reject", note: "ok" }).success).toBe(false);
    outbox.length = 0;
    expect(await decideSpace({ user: f.users.admin, slug: slug(), body: { action: "reject", note: "Add the opening hours please" } })).toEqual({ slug: slug(), status: "rejected" });
    await flush();
    expect(outbox.find((m) => m.to === newbie.email)?.text).toContain("Add the opening hours");
    expect((await mySpaces(newbie)).items.find((i) => i.slug === slug())).toMatchObject({ status: "rejected", reviewNote: "Add the opening hours please" });
    await expect(decideSpace({ user: f.users.admin, slug: slug(), body: { action: "reject", note: "again please" } })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(resubmitSpace({ user: f.users.member, slug: slug() })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await resubmitSpace({ user: newbie, slug: slug() })).toEqual({ slug: slug(), status: "pending" });
    await expect(resubmitSpace({ user: newbie, slug: slug() })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("approving makes it public, turns the owner into an owner, notifies them and writes an audit entry", async () => {
    expect(await decideSpace({ user: f.users.admin, slug: slug(), body: { action: "approve" } })).toEqual({ slug: slug(), status: "approved" });
    const [u] = (await db.execute(sql`select role from "user" where id = ${newbie.id}`)).rows;
    expect(u!.role).toBe("owner");
    expect((await getSpaceDetail(slug(), null)).slug).toBe(slug());
    const note = await db.execute(sql`select 1 from notifications where user_id = ${newbie.id} and type = 'space.approved'`);
    expect(note.rows).toHaveLength(1);
    const audit = await db.execute(sql`select 1 from audit_log where entity = 'space' and action = 'space.approved' and actor_id = ${f.users.admin.id}`);
    expect(audit.rows.length).toBeGreaterThanOrEqual(1);
    await expect(decideSpace({ user: f.users.admin, slug: slug(), body: { action: "approve" } })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("does not demote an admin who lists a space", async () => {
    const own = await createSpace({ user: f.users.admin, body: body({ name: `Admin place ${f.tag}` }) });
    await decideSpace({ user: f.users.admin, slug: own.slug, body: { action: "approve" } });
    const [u] = (await db.execute(sql`select role from "user" where id = ${f.users.admin.id}`)).rows;
    expect(u!.role).toBe("admin");
    await db.execute(sql`delete from spaces where slug = ${own.slug}`);
  });

  it("will not take a space down while bookings are still coming, but will once they are over", async () => {
    await db.execute(sql`update spaces set status = 'approved' where id = ${f.spaceId}`);
    const day = dayFromNow(3);
    await createBooking({ user: f.users.member, body: { spaceSlug: f.slug, roomId: f.meeting.id, startsAt: at(day, 10), endsAt: at(day, 11), seats: 1, unit: "hour" } });
    await expect(decideSpace({ user: f.users.admin, slug: f.slug, body: { action: "archive" } })).rejects.toMatchObject({ code: "CONFLICT" });
    const later = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    expect(await decideSpace({ user: f.users.admin, slug: f.slug, body: { action: "archive" }, now: later })).toMatchObject({ status: "archived" });
    await expect(getSpaceDetail(f.slug, null)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await decideSpace({ user: f.users.admin, slug: f.slug, body: { action: "approve" } })).toMatchObject({ status: "approved" });
  });
});

describe("my bookings list", () => {
  it("carries the space and room names, the room type, and whether I reviewed it", async () => {
    const res = await listMyBookings(f.users.member, { limit: 5 });
    expect(res.items[0]).toMatchObject({ spaceSlug: f.slug, spaceNameEn: `Space ${f.tag}`, spaceNameAr: "مساحة", roomNameEn: "Meeting", roomType: "meeting_room", reviewed: false, timezone: "Asia/Beirut" });
  });

  it("shows a request nobody answered in time as expired", async () => {
    const day = dayFromNow(6);
    const asked = await createBooking({ user: f.users.otherMember, body: { spaceSlug: f.slug, roomId: f.hall.id, startsAt: at(day, 10), endsAt: at(day, 11), seats: 1, unit: "hour" } });
    expect(asked.status).toBe("held");
    expect((await listMyBookings(f.users.otherMember, { limit: 5 })).items.find((b) => b.id === asked.id)!.status).toBe("held");
    await db.execute(sql`update bookings set hold_expires_at = now() - interval '1 minute' where id = ${asked.id}`);
    expect((await listMyBookings(f.users.otherMember, { limit: 5 })).items.find((b) => b.id === asked.id)!.status).toBe("expired");
  });
});
