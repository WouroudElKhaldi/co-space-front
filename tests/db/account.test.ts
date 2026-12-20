import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { auth } from "@/lib/auth";
import { createBooking } from "@/features/bookings/service";
import { deleteMe, deleteMeBody, getMe, updateMe, updateMeBody } from "@/features/account/service";
import { createReview } from "@/features/reviews/service";
import { listSpaceReviews } from "@/features/reviews/service";
import { saveSpace } from "@/features/saved/service";
import { sendEnquiry } from "@/features/enquiries/service";
import { rsvp, createEvent } from "@/features/events/service";
import type { SessionUser } from "@/lib/http";
import { at, dayFromNow, makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
let person: SessionUser;
const password = "a-long-enough-password";

beforeAll(async () => {
  f = await makeFixture();
  person = { id: `${f.tag}-leaver`, name: "Maya Haddad", email: `${f.tag}-leaver@fixture.test`, role: "member", locale: "en" };
  await db.execute(sql`insert into "user" (id, name, email, email_verified) values (${person.id}, ${person.name}, ${person.email}, true)`);
  const hash = await (await auth.$context).password.hash(password);
  await db.execute(sql`insert into account (id, user_id, account_id, provider_id, password) values (${`${f.tag}-acc`}, ${person.id}, ${person.id}, 'credential', ${hash})`);
  await db.execute(sql`insert into session (id, user_id, token, expires_at) values (${`${f.tag}-ses`}, ${person.id}, ${`${f.tag}-tok`}, now() + interval '1 day')`);
});
afterAll(async () => {
  await db.execute(sql`delete from audit_log where actor_id = ${person.id}`);
  await f.cleanup();
});

describe("my account", () => {
  it("shows me, and changes only the name and the language", async () => {
    expect(await getMe(person)).toMatchObject({ id: person.id, name: "Maya Haddad", email: person.email, role: "member", locale: "en", emailVerified: true });
    expect(await updateMe(person, { name: "Maya H.", locale: "ar" })).toMatchObject({ name: "Maya H.", locale: "ar" });
    expect(await updateMe(person, { locale: "en" })).toMatchObject({ name: "Maya H.", locale: "en" });
  });

  it("refuses to change the email, the role or nothing at all", () => {
    for (const bad of [{ email: "x@y.co" }, { role: "admin" }, {}, { locale: "fr" }, { name: "" }]) expect(updateMeBody.safeParse(bad).success).toBe(false);
    expect(deleteMeBody.safeParse({}).success).toBe(false);
  });
});

describe("deleting my account", () => {
  it("refuses a wrong password and changes nothing", async () => {
    await expect(deleteMe({ user: person, password: "not-my-password" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await getMe(person)).email).toBe(person.email);
  });

  it("refuses while the person still has a space", async () => {
    await db.execute(sql`update spaces set owner_id = ${person.id} where id = ${f.pendingId}`);
    await expect(deleteMe({ user: person, password })).rejects.toMatchObject({ code: "CONFLICT" });
    await db.execute(sql`update spaces set owner_id = ${f.users.owner.id} where id = ${f.pendingId}`);
  });

  it("removes the person but keeps what others need, and cancels what was coming", async () => {
    const past = dayFromNow(2);
    const finished = await createBooking({ user: person, body: { spaceSlug: f.slug, roomId: f.meeting.id, startsAt: at(past, 10), endsAt: at(past, 11), seats: 1, unit: "hour" } });
    await createReview({ user: person, bookingId: finished.id, body: { rating: 4, body: "Nice" }, now: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) });
    const coming = await createBooking({ user: person, body: { spaceSlug: f.slug, roomId: f.lounge.id, startsAt: at(dayFromNow(9), 10), endsAt: at(dayFromNow(9), 11), seats: 2, unit: "hour" } });
    const event = await createEvent({ user: f.users.owner, spaceSlug: f.slug, body: { title: "Meetup", description: "", startsAt: at(dayFromNow(12), 18), endsAt: at(dayFromNow(12), 19), capacity: 5 } });
    await rsvp({ user: person, eventId: event.id });
    await saveSpace(person, f.slug);
    await sendEnquiry({ user: person, body: { name: "Maya", email: person.email, topic: "other", message: "Hello there" } });

    expect(await deleteMe({ user: person, password })).toEqual({ deleted: true });

    const count = async (query: ReturnType<typeof sql>) => Number((await db.execute(query)).rows[0]!.n);
    expect(await count(sql`select count(*) n from session where user_id = ${person.id}`)).toBe(0);
    expect(await count(sql`select count(*) n from account where user_id = ${person.id}`)).toBe(0);
    expect(await count(sql`select count(*) n from saved_spaces where user_id = ${person.id}`)).toBe(0);
    expect(await count(sql`select count(*) n from event_rsvps where user_id = ${person.id}`)).toBe(0);
    expect(await count(sql`select count(*) n from enquiries where user_id = ${person.id}`)).toBe(0);
    const [row] = (await db.execute(sql`select name, email, role from "user" where id = ${person.id}`)).rows;
    expect(row).toMatchObject({ name: "Deleted user", role: "member" });
    expect(String(row!.email)).toMatch(/@deleted\.invalid$/);

    const [booking] = (await db.execute(sql`select status from bookings where id = ${coming.id}`)).rows;
    expect(booking!.status).toBe("cancelled");
    expect(await count(sql`select count(*) n from occupancy where booking_id = ${coming.id} and active`)).toBe(0);
    const [old] = (await db.execute(sql`select status from bookings where id = ${finished.id}`)).rows;
    expect(old!.status).toBe("cancelled"); // it was still in the future in this test, so it was cancelled too

    const reviews = await listSpaceReviews({ slug: f.slug, viewer: null, query: { limit: 10 } });
    expect(reviews.items.find((r) => r.body === "Nice")?.author).toBe("Deleted user");
    // The seats are free again for someone else.
    await expect(createBooking({ user: f.users.member, body: { spaceSlug: f.slug, roomId: f.lounge.id, startsAt: at(dayFromNow(9), 10), endsAt: at(dayFromNow(9), 11), seats: 2, unit: "hour" } })).resolves.toBeDefined();
  });

  it("can not be repeated once the sign-in is gone", async () => {
    await expect(deleteMe({ user: person, password })).rejects.toMatchObject({ code: "VALIDATION" });
  });
});
