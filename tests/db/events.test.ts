import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { cancelEvent, cancelRsvp, createEvent, getEvent, listAttendees, listEvents, rsvp, updateEvent } from "@/features/events/service";
import type { SessionUser } from "@/lib/http";
import { at, dayFromNow, makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
});
afterAll(() => f.cleanup());

const make = (over: Partial<Parameters<typeof createEvent>[0]["body"]> = {}, user = f.users.owner, slug = f.slug) =>
  createEvent({
    user,
    spaceSlug: slug,
    body: { title: "Meetup", description: "Come", startsAt: at(dayFromNow(5), 17), endsAt: at(dayFromNow(5), 19), capacity: 3, ...over },
  });

// People who are not in the fixture, for the crowd tests.
async function crowd(n: number): Promise<SessionUser[]> {
  const users = Array.from({ length: n }, (_, i): SessionUser => ({ id: `${f.tag}-crowd${i}`, name: `Crowd ${i}`, email: `${f.tag}-crowd${i}@fixture.test`, role: "member", locale: "en" }));
  for (const u of users) await db.execute(sql`insert into "user" (id, name, email, email_verified) values (${u.id}, ${u.name}, ${u.email}, true)`);
  return users;
}

describe("creating events", () => {
  it("lets the space owner and an admin create one, in English and Arabic", async () => {
    const event = await make({ title: "Meetup", titleAr: "لقاء", roomId: f.hall.id, capacity: 40 });
    expect(event).toMatchObject({ title: "Meetup", titleAr: "لقاء", capacity: 40, seatsTaken: 0, seatsLeft: 40, cancelled: false, roomId: f.hall.id });
    await expect(make({}, f.users.admin)).resolves.toMatchObject({ seatsLeft: 3 });
  });

  it("refuses a member, and another owner", async () => {
    await expect(make({}, f.users.member)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(make({}, f.users.otherOwner)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("does not reveal a space that is not approved", async () => {
    await expect(make({}, f.users.member, f.pendingSlug)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(make({}, f.users.owner, f.pendingSlug)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("checks the dates, the room and the capacity", async () => {
    await expect(make({ startsAt: at(dayFromNow(-1), 9), endsAt: at(dayFromNow(-1), 10) })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(make({ endsAt: at(dayFromNow(5), 16) })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(make({ roomId: f.hall.id, capacity: 51 })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(make({ roomId: "00000000-0000-4000-8000-000000000000" })).rejects.toMatchObject({ code: "VALIDATION" });
  });
});

describe("places", () => {
  it("takes a place, asking twice takes only one, and a place can be given back", async () => {
    const event = await make();
    expect(await rsvp({ user: f.users.member, eventId: event.id })).toMatchObject({ seatsTaken: 1, seatsLeft: 2, myRsvp: "going" });
    expect(await rsvp({ user: f.users.member, eventId: event.id })).toMatchObject({ seatsTaken: 1 });
    expect(await cancelRsvp({ user: f.users.member, eventId: event.id })).toMatchObject({ seatsTaken: 0, seatsLeft: 3, myRsvp: "cancelled" });
    expect(await cancelRsvp({ user: f.users.member, eventId: event.id })).toMatchObject({ seatsTaken: 0 });
    expect(await rsvp({ user: f.users.member, eventId: event.id })).toMatchObject({ seatsTaken: 1, myRsvp: "going" });
  });

  it("refuses when full, and a freed place can be taken by someone else", async () => {
    const event = await make({ capacity: 1 });
    await rsvp({ user: f.users.member, eventId: event.id });
    await expect(rsvp({ user: f.users.otherMember, eventId: event.id })).rejects.toMatchObject({ code: "CONFLICT", message: "This event is full" });
    await cancelRsvp({ user: f.users.member, eventId: event.id });
    await expect(rsvp({ user: f.users.otherMember, eventId: event.id })).resolves.toMatchObject({ seatsLeft: 0 });
  });

  it("two people taking the last place at once: exactly one gets it", async () => {
    const event = await make({ capacity: 1 });
    const results = await Promise.allSettled([rsvp({ user: f.users.member, eventId: event.id }), rsvp({ user: f.users.otherMember, eventId: event.id })]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await getEvent(event.id, null)).seatsTaken).toBe(1);
  });

  it("20 people for the last 3 places at once: exactly 3 get one", async () => {
    const event = await make({ capacity: 3 });
    const people = await crowd(20);
    const results = await Promise.allSettled(people.map((user) => rsvp({ user, eventId: event.id })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    const lost = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(lost.every((r) => r.reason.code === "CONFLICT")).toBe(true);
    const { rows } = await db.execute(sql`select count(*)::int as n from event_rsvps where event_id = ${event.id} and status = 'going'`);
    expect(rows[0]).toMatchObject({ n: 3 });
  });

  it("refuses an event that started or was cancelled", async () => {
    const event = await make();
    await expect(rsvp({ user: f.users.member, eventId: event.id, now: new Date(event.startsAt.getTime() + 1000) })).rejects.toMatchObject({ code: "CONFLICT" });
    await cancelEvent({ user: f.users.owner, eventId: event.id });
    await expect(rsvp({ user: f.users.member, eventId: event.id })).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("managing events", () => {
  it("cancelling tells everyone who had a place", async () => {
    const event = await make();
    await rsvp({ user: f.users.member, eventId: event.id });
    await rsvp({ user: f.users.otherMember, eventId: event.id });
    expect(await cancelEvent({ user: f.users.owner, eventId: event.id })).toMatchObject({ cancelled: true });
    const { rows } = await db.execute(sql`select count(*)::int as n from notifications where type = 'event.cancelled' and data->>'eventId' = ${event.id}`);
    expect(rows[0]).toMatchObject({ n: 2 });
  });

  it("never lets the capacity drop below the people who have a place", async () => {
    const event = await make({ capacity: 3 });
    await rsvp({ user: f.users.member, eventId: event.id });
    await rsvp({ user: f.users.otherMember, eventId: event.id });
    await expect(updateEvent({ user: f.users.owner, eventId: event.id, body: { capacity: 1 } })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(updateEvent({ user: f.users.owner, eventId: event.id, body: { capacity: 2, title: "Renamed" } })).resolves.toMatchObject({ capacity: 2, title: "Renamed" });
  });

  it("only the owner or an admin can change or cancel; others see nothing", async () => {
    const event = await make();
    for (const user of [f.users.member, f.users.otherOwner]) {
      await expect(updateEvent({ user, eventId: event.id, body: { title: "Hacked" } })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(cancelEvent({ user, eventId: event.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(listAttendees(user, event.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    await rsvp({ user: f.users.member, eventId: event.id });
    const { items } = await listAttendees(f.users.owner, event.id);
    expect(items.map((a) => a.userId)).toEqual([f.users.member.id]);
    await expect(updateEvent({ user: f.users.admin, eventId: event.id, body: { title: "By admin" } })).resolves.toMatchObject({ title: "By admin" });
  });
});

describe("reading events", () => {
  it("lists upcoming events of approved spaces with their places left, without cancelled ones", async () => {
    const kept = await make({ title: "Kept" });
    const gone = await make({ title: "Gone" });
    await cancelEvent({ user: f.users.owner, eventId: gone.id });
    const { items } = await listEvents({ limit: 50, spaceSlug: f.slug, locale: "en" });
    expect(items.map((i) => i.id)).toContain(kept.id);
    expect(items.map((i) => i.id)).not.toContain(gone.id);
    expect(items.every((i) => i.spaceSlug === f.slug && i.spaceName === `Space ${f.slug}`)).toBe(true);
    const sorted = [...items].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    expect(items.map((i) => i.id)).toEqual(sorted.map((i) => i.id));
  });

  it("pages with a cursor and never repeats an event", async () => {
    const first = await listEvents({ limit: 2, spaceSlug: f.slug, locale: "en" });
    expect(first.nextCursor).not.toBeNull();
    const second = await listEvents({ limit: 2, spaceSlug: f.slug, locale: "en", cursor: first.nextCursor! });
    expect(second.items.some((e) => first.items.some((a) => a.id === e.id))).toBe(false);
  });

  it("hides an event of an unapproved space from the public", async () => {
    const [row] = (
      await db.execute(sql`insert into events (space_id, title, starts_at, ends_at, capacity) values (${f.pendingId}, 'Secret', ${at(dayFromNow(6), 10)}, ${at(dayFromNow(6), 11)}, 5) returning id`)
    ).rows as { id: string }[];
    await expect(getEvent(row!.id, null)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getEvent(row!.id, f.users.member)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getEvent(row!.id, f.users.owner)).resolves.toMatchObject({ title: "Secret" });
    await expect(rsvp({ user: f.users.member, eventId: row!.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("event details for the new pages", () => {
  const rich = {
    kind: "talk" as const,
    coverUrl: "https://images.example/cover.jpg",
    hostName: "Lina",
    schedule: [
      { time: "18:00", textEn: "Doors open", textAr: "فتح الأبواب" },
      { time: "18:30", textEn: "Talk", textAr: "الحديث" },
    ],
  };

  it("keeps a kind, a cover, a host and a schedule, and lists the city", async () => {
    const event = await make(rich);
    expect(event).toMatchObject({ ...rich, city: { slug: f.tag, nameEn: "City", nameAr: "مدينة" } });
    const plain = await make();
    expect(plain).toMatchObject({ kind: null, coverUrl: null, hostName: null, schedule: null });
  });

  it("filters the list by kind and by city", async () => {
    const talk = await make({ ...rich, title: "A talk" });
    await make({ kind: "social", title: "A party" });
    const talks = await listEvents({ limit: 50, locale: "en", city: f.tag, kind: "talk" });
    expect(talks.items.map((e) => e.id)).toContain(talk.id);
    expect(talks.items.every((e) => e.kind === "talk")).toBe(true);
    expect((await listEvents({ limit: 50, locale: "en", city: "no-such-city" })).items).toEqual([]);
    expect((await listEvents({ limit: 50, locale: "en", city: f.tag, kind: "quiet" })).items).toEqual([]);
  });

  it("can change and clear the extra fields", async () => {
    const event = await make(rich);
    expect(await updateEvent({ user: f.users.owner, eventId: event.id, body: { kind: "learn", hostName: null, schedule: null } })).toMatchObject({ kind: "learn", hostName: null, schedule: null, coverUrl: rich.coverUrl });
  });

  it("refuses a cover that is not https and a schedule with a bad time", async () => {
    const { createEventBody } = await import("@/features/events/schema");
    const base = { title: "Xy", startsAt: new Date(), endsAt: new Date(), capacity: 5 };
    expect(createEventBody.safeParse({ ...base, coverUrl: "http://images.example/a.jpg" }).success).toBe(false);
    expect(createEventBody.safeParse({ ...base, coverUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(createEventBody.safeParse({ ...base, schedule: [{ time: "25:00", textEn: "a", textAr: "ب" }] }).success).toBe(false);
    expect(createEventBody.safeParse({ ...base, kind: "party" }).success).toBe(false);
    expect(createEventBody.safeParse({ ...base, ...rich }).success).toBe(true);
  });
});
