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
    coverUrl: "https://images.unsplash.com/photo-1/cover.jpg",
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
    expect(createEventBody.safeParse({ ...base, coverUrl: "https://evil.example/a.jpg" }).success).toBe(false);
    expect(createEventBody.safeParse({ ...base, coverUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(createEventBody.safeParse({ ...base, schedule: [{ time: "25:00", textEn: "a", textAr: "ب" }] }).success).toBe(false);
    expect(createEventBody.safeParse({ ...base, kind: "party" }).success).toBe(false);
    expect(createEventBody.safeParse({ ...base, ...rich }).success).toBe(true);
  });
});

describe("busy days", () => {
  const day = () => dayFromNow(20);
  const city = () => ({ city: f.tag, locale: "en" as const });

  it("lists many events on one day in start order, with the whole day's total on every page", async () => {
    const hours = [18, 9, 14, 11, 16];
    for (const h of hours) await make({ title: `At ${h}`, startsAt: at(day(), h), endsAt: at(day(), h + 1) });
    await make({ title: "Next day", startsAt: at(dayFromNow(21), 10), endsAt: at(dayFromNow(21), 11) });

    const range = { ...city(), from: day(), to: day() };
    const all = await listEvents({ ...range, limit: 50 });
    expect(all.items.map((e) => e.title)).toEqual(["At 9", "At 11", "At 14", "At 16", "At 18"]);
    expect(all.items.every((e) => e.day === day())).toBe(true);
    expect(all.dayTotals).toEqual({ [day()]: 5 });

    // A page that stops in the middle of the day still says how many the day has.
    const first = await listEvents({ ...range, limit: 3 });
    expect(first.items).toHaveLength(3);
    expect(first.dayTotals[day()]).toBe(5);
    const second = await listEvents({ ...range, limit: 3, cursor: first.nextCursor! });
    expect(second.items.map((e) => e.title)).toEqual(["At 16", "At 18"]);
    expect(second.nextCursor).toBeNull();
  });

  it("lists a range of days and counts each day separately", async () => {
    const res = await listEvents({ ...city(), from: day(), to: dayFromNow(21), limit: 50 });
    expect(res.dayTotals).toEqual({ [day()]: 5, [dayFromNow(21)]: 1 });
    expect(res.items).toHaveLength(6);
    expect((await listEvents({ ...city(), from: dayFromNow(22), to: dayFromNow(30), limit: 50 })).items).toEqual([]);
  });

  it("filters the day by kind and puts an event on its Beirut day, even late at night", async () => {
    await make({ title: "Late", kind: "social", startsAt: at(dayFromNow(25), 23, 30), endsAt: at(dayFromNow(26), 1) });
    const res = await listEvents({ ...city(), kind: "social", from: dayFromNow(25), to: dayFromNow(25), limit: 10 });
    expect(res.items.map((e) => e.title)).toEqual(["Late"]);
    expect(res.dayTotals).toEqual({ [dayFromNow(25)]: 1 });
    expect((await listEvents({ ...city(), kind: "talk", from: dayFromNow(25), to: dayFromNow(25), limit: 10 })).items).toEqual([]);
  });

  it("counts events per day for a month, with the same filters", async () => {
    const month = day().slice(0, 7);
    const cal = await (await import("@/features/events/service")).eventCalendar({ month, city: f.tag });
    expect(cal.timezone).toBe("Asia/Beirut");
    expect(cal.days[0]!.date).toBe(`${month}-01`);
    expect(cal.days.length).toBeGreaterThanOrEqual(28);
    expect(cal.days.find((d) => d.date === day())!.count).toBe(5);
    if (dayFromNow(21).startsWith(month)) expect(cal.days.find((d) => d.date === dayFromNow(21))!.count).toBe(1);
    const quiet = await (await import("@/features/events/service")).eventCalendar({ month, city: f.tag, kind: "quiet" });
    expect(quiet.days.every((d) => d.count === 0)).toBe(true);
  });

  it("refuses a range that ends before it starts or is too long", async () => {
    await expect(listEvents({ from: dayFromNow(10), to: dayFromNow(5), limit: 5, locale: "en" })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(listEvents({ from: dayFromNow(1), to: dayFromNow(900), limit: 5, locale: "en" })).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("lets events in different rooms, and events without a room, share the same hours", async () => {
    const d = dayFromNow(30);
    await make({ title: "Hall", roomId: f.hall.id, capacity: 10, startsAt: at(d, 18), endsAt: at(d, 20) });
    await make({ title: "Meeting", roomId: f.meeting.id, capacity: 2, startsAt: at(d, 18), endsAt: at(d, 20) });
    await make({ title: "Anywhere", startsAt: at(d, 18), endsAt: at(d, 20) });
    await make({ title: "Anywhere 2", startsAt: at(d, 18), endsAt: at(d, 20) });
    expect((await listEvents({ ...city(), from: d, to: d, limit: 10 })).dayTotals[d]).toBe(4);
  });
});

describe("events and the room they use", () => {
  const d = () => dayFromNow(40);
  const inRoom = (roomId: string, from: number, to: number, over = {}) => make({ roomId, capacity: 2, startsAt: at(d(), from), endsAt: at(d(), to), ...over });

  it("refuses two events in the same room at overlapping times, but allows back to back", async () => {
    await inRoom(f.meeting.id, 10, 12);
    await expect(inRoom(f.meeting.id, 11, 13)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(inRoom(f.meeting.id, 9, 11)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(inRoom(f.meeting.id, 12, 13)).resolves.toBeDefined();
  });

  it("blocks bookings of that room while the event lasts", async () => {
    const { createBooking } = await import("@/features/bookings/service");
    const { getAvailability } = await import("@/features/bookings/availability");
    const book = (from: number, to: number) => createBooking({ user: f.users.member, body: { spaceSlug: f.slug, roomId: f.meeting.id, startsAt: at(d(), from), endsAt: at(d(), to), seats: 1, unit: "hour" } });
    await expect(book(10, 11)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(book(12, 13)).rejects.toMatchObject({ code: "CONFLICT" }); // the second event, 12 to 13
    await expect(book(14, 15)).resolves.toBeDefined();
    const slots = await getAvailability({ slug: f.slug, roomId: f.meeting.id, query: { date: d(), seats: 1, durationMinutes: 60 }, viewer: null });
    expect(slots.slots.find((s) => s.startsAt === at(d(), 10).toISOString())).toMatchObject({ free: 0 });
  });

  it("refuses an event over an existing booking, and tells which one", async () => {
    const { createBooking } = await import("@/features/bookings/service");
    await createBooking({ user: f.users.member, body: { spaceSlug: f.slug, roomId: f.meeting.id, startsAt: at(d(), 16), endsAt: at(d(), 17), seats: 1, unit: "hour" } });
    await expect(inRoom(f.meeting.id, 15, 18)).rejects.toMatchObject({ code: "CONFLICT", details: { bookings: [expect.objectContaining({ roomNameEn: "Meeting" })] } });
  });

  it("frees the room when the event is cancelled, moved or loses its room", async () => {
    const a = await inRoom(f.hall.id, 8, 9, { capacity: 5 });
    await expect(inRoom(f.hall.id, 8, 9, { capacity: 5 })).rejects.toMatchObject({ code: "CONFLICT" });
    await cancelEvent({ user: f.users.owner, eventId: a.id });
    const b = await inRoom(f.hall.id, 8, 9, { capacity: 5 });
    await updateEvent({ user: f.users.owner, eventId: b.id, body: { startsAt: at(d(), 20), endsAt: at(d(), 21) } });
    const c = await inRoom(f.hall.id, 8, 9, { capacity: 5 }); // the old hour is free again
    await expect(updateEvent({ user: f.users.owner, eventId: c.id, body: { startsAt: at(d(), 20, 30), endsAt: at(d(), 21, 30) } })).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await getEvent(c.id, f.users.owner)).startsAt).toEqual(at(d(), 8)); // a refused move changes nothing
    await updateEvent({ user: f.users.owner, eventId: b.id, body: { roomId: null } });
    await expect(updateEvent({ user: f.users.owner, eventId: c.id, body: { startsAt: at(d(), 20), endsAt: at(d(), 21) } })).resolves.toBeDefined();
  });

  it("lets only one of two events racing for the same room win", async () => {
    const results = await Promise.allSettled([inRoom(f.lounge.id, 6, 7, { capacity: 3 }), inRoom(f.lounge.id, 6, 7, { capacity: 3, title: "Rival" })]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ code: "CONFLICT" });
  });
});

describe("my place in the list", () => {
  it("shows a signed-in person their own place on every item, and nothing for a visitor", async () => {
    const d = dayFromNow(50);
    const a = await make({ title: "Mine", startsAt: at(d, 10), endsAt: at(d, 11) });
    const b = await make({ title: "Left", startsAt: at(d, 12), endsAt: at(d, 13) });
    const c = await make({ title: "Never", startsAt: at(d, 14), endsAt: at(d, 15) });
    await rsvp({ user: f.users.member, eventId: a.id });
    await rsvp({ user: f.users.member, eventId: b.id });
    await cancelRsvp({ user: f.users.member, eventId: b.id });
    const query = { city: f.tag, from: d, to: d, limit: 10, locale: "en" as const };

    const mine = await listEvents(query, new Date(), f.users.member);
    expect(Object.fromEntries(mine.items.map((e) => [e.id, e.myRsvp]))).toEqual({ [a.id]: "going", [b.id]: "cancelled", [c.id]: null });
    // Someone else's place is not shown to me.
    expect((await listEvents(query, new Date(), f.users.otherMember)).items.every((e) => e.myRsvp === null)).toBe(true);
    expect((await listEvents(query)).items.every((e) => !("myRsvp" in e))).toBe(true);
  });
});
