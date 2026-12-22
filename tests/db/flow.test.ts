import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { auth } from "@/lib/auth";
import { outbox } from "@/lib/email";
import { env } from "@/lib/env";
import { GET as getBooking_, POST as postBooking } from "@/app/api/v1/bookings/route";
import { GET as getQuote } from "@/app/api/v1/bookings/quote/route";
import { POST as cancel } from "@/app/api/v1/bookings/[id]/cancel/route";
import { POST as decide } from "@/app/api/v1/bookings/[id]/decision/route";
import { POST as postReview } from "@/app/api/v1/bookings/[id]/review/route";
import { GET as getMe, PATCH as patchMe } from "@/app/api/v1/me/route";
import { GET as getNotifications } from "@/app/api/v1/me/notifications/route";
import { GET as getMySpaces } from "@/app/api/v1/me/spaces/route";
import { GET as getSpace } from "@/app/api/v1/spaces/[slug]/route";
import { GET as getReviews } from "@/app/api/v1/spaces/[slug]/reviews/route";
import { GET as getSeats } from "@/app/api/v1/spaces/[slug]/rooms/[roomId]/seats/route";
import { GET as listSpaces, POST as postSpace } from "@/app/api/v1/spaces/route";
import { PATCH as patchStudioSpace } from "@/app/api/v1/studio/spaces/[slug]/route";
import { GET as getFloors, POST as postFloor } from "@/app/api/v1/studio/spaces/[slug]/floors/route";
import { GET as studioBookings } from "@/app/api/v1/studio/spaces/[slug]/bookings/route";
import { POST as adminDecision } from "@/app/api/v1/admin/spaces/[slug]/decision/route";
import { at, dayFromNow } from "./fixtures";

// The whole journey through the real route handlers and real sign-in cookies, the way the browser does it.
const origin = new URL(env.BETTER_AUTH_URL).origin;
const tag = `f${randomBytes(3).toString("hex")}`;
const password = "a-long-enough-password";
const people = { lister: `${tag}-lister@flow-test.local`, member: `${tag}-member@flow-test.local`, admin: `${tag}-admin@flow-test.local` };
const cookies: Record<string, string> = {};

type Handler = (request: Request, context: { params?: Promise<Record<string, string>> }) => Promise<Response>;
async function call(handler: Handler, method: string, path: string, options: { as?: keyof typeof people; body?: unknown; params?: Record<string, string>; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { origin, "x-forwarded-for": `10.77.${tag.length}.1`, ...options.headers };
  if (options.as) headers.cookie = cookies[options.as]!;
  if (options.body !== undefined) headers["content-type"] = "application/json";
  const response = await handler(new Request(`${origin}/api/v1${path}`, { method, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) }), { params: Promise.resolve(options.params ?? {}) });
  return { status: response.status, body: (await response.json().catch(() => null)) as any };
}

async function signUpAndIn(key: keyof typeof people) {
  const email = people[key];
  const authPost = (path: string, body: unknown) =>
    auth.handler(new Request(`${origin}/api/auth${path}`, { method: "POST", headers: { "content-type": "application/json", origin, "x-forwarded-for": `10.78.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` }, body: JSON.stringify(body) }));
  expect((await authPost("/sign-up/email", { name: `Flow ${key}`, email, password })).status).toBe(200);
  // The link in the email, exactly as the person would click it.
  const link = outbox.filter((m) => m.to === email).at(-1)!.text.split("\n").find((l) => l.startsWith("http"))!;
  await auth.handler(new Request(link));
  const signedIn = await authPost("/sign-in/email", { email, password });
  expect(signedIn.status).toBe(200);
  cookies[key] = signedIn.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
}

let slug = "";
let roomId = "";
let seatIds: string[] = [];
let bookingId = "";
const day = () => dayFromNow(3);

beforeAll(async () => {
  for (const key of Object.keys(people) as (keyof typeof people)[]) await signUpAndIn(key);
  await db.execute(sql`update "user" set role = 'admin' where email = ${people.admin}`);
  await db.execute(sql`insert into cities (slug, name_en, name_ar, lat, lng) values (${tag}, 'Flow city', 'مدينة', 33, 35)`);
});
afterAll(async () => {
  await db.execute(sql`delete from audit_log where actor_id in (select id from "user" where email like ${`${tag}-%`})`);
  await db.execute(sql`delete from bookings where user_id in (select id from "user" where email like ${`${tag}-%`})`);
  await db.execute(sql`delete from spaces where city_id = (select id from cities where slug = ${tag})`);
  await db.execute(sql`delete from cities where slug = ${tag}`);
  await db.execute(sql`delete from "user" where email like ${`${tag}-%`}`);
});

describe("from sign-up to a review", () => {
  it("knows who is signed in, and nobody when there is no cookie", async () => {
    expect((await call(getMe, "GET", "/me", { as: "member" })).body).toMatchObject({ email: people.member, role: "member" });
    expect((await call(getMe, "GET", "/me")).status).toBe(401);
  });

  it("lists a space, which stays hidden while it waits", async () => {
    const listing = {
      as: "lister" as const,
      body: { citySlug: tag, name: `Flow Space ${tag}`, address: "Hamra", lat: 33.9, lng: 35.5, bookingMode: "instant", openingHours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opensAt: "00:00", closesAt: "23:59" })) },
    };
    // Someone who is booking has to switch to hosting first.
    expect((await call(getMe, "GET", "/me", { as: "lister" })).body.mode).toBe("booking");
    const refused = await call(postSpace, "POST", "/spaces", listing);
    expect(refused.status).toBe(403);
    expect(refused.body.error.details).toEqual({ switchTo: "hosting" });
    expect((await call(patchMe, "PATCH", "/me", { as: "lister", body: { mode: "admin" } })).status).toBe(400);
    expect((await call(patchMe, "PATCH", "/me", { as: "lister", body: { mode: "hosting" } })).body).toMatchObject({ mode: "hosting", role: "member" });
    const created = await call(postSpace, "POST", "/spaces", listing);
    expect(created.status).toBe(201);
    slug = created.body.slug;
    expect((await call(getSpace, "GET", `/spaces/${slug}`, { params: { slug } })).status).toBe(404);
    expect((await call(getSpace, "GET", `/spaces/${slug}`, { as: "lister", params: { slug } })).status).toBe(200);
    expect((await call(getSpace, "GET", `/spaces/${slug}`, { as: "member", params: { slug } })).status).toBe(404);
    expect((await call(getMySpaces, "GET", "/me/spaces", { as: "lister" })).body.items[0]).toMatchObject({ slug, status: "pending" });
  });

  it("lets the lister build a floor with a seat room and set the rules, and nobody else", async () => {
    const floor = {
      nameEn: "Ground", nameAr: "الأرضي", level: 0, widthM: 20, depthM: 15, fixtures: [],
      rooms: [{ type: "shared_lounge", nameEn: "Desks", nameAr: "مكاتب", x: 1, y: 1, width: 8, depth: 6, capacity: 3, bookingUnit: "seat", rates: [{ unit: "hour", priceCents: 500 }], amenities: [] }],
    };
    expect((await call(postFloor, "POST", `/studio/spaces/${slug}/floors`, { as: "member", params: { slug }, body: floor })).status).toBe(404);
    expect((await call(postFloor, "POST", `/studio/spaces/${slug}/floors`, { as: "lister", params: { slug }, body: floor })).status).toBe(201);
    expect((await call(patchStudioSpace, "PATCH", `/studio/spaces/${slug}`, { as: "lister", params: { slug }, body: { minBookingMinutes: 30 } })).status).toBe(200);

    const floors = await call(getFloors, "GET", `/studio/spaces/${slug}/floors`, { as: "lister", params: { slug } });
    const room = floors.body.items[0].rooms[0];
    roomId = room.id;
    seatIds = room.seats.map((s: { id: string }) => s.id);
    expect(seatIds).toHaveLength(3);
  });

  it("is refused to everyone but an admin when approving, then goes public and makes the lister an owner", async () => {
    expect((await call(adminDecision, "POST", `/admin/spaces/${slug}/decision`, { as: "lister", params: { slug }, body: { action: "approve" } })).status).toBe(404);
    expect((await call(adminDecision, "POST", `/admin/spaces/${slug}/decision`, { as: "admin", params: { slug }, body: { action: "approve" } })).body).toEqual({ slug, status: "approved" });
    expect((await call(getSpace, "GET", `/spaces/${slug}`, { params: { slug } })).body.floors[0].rooms[0].id).toBe(roomId);
    expect((await call(listSpaces, "GET", `/spaces?city=${tag}`)).body.items.map((i: { slug: string }) => i.slug)).toEqual([slug]);
    expect((await call(getMe, "GET", "/me", { as: "lister" })).body.role).toBe("owner");
  });

  it("books exactly the seat chosen, and shows it taken on the seat map", async () => {
    const q = new URLSearchParams({ spaceSlug: slug, roomId, startsAt: at(day(), 10).toISOString(), endsAt: at(day(), 11).toISOString(), seats: "1", resourceIds: seatIds[1]! });
    expect((await call(getQuote, "GET", `/bookings/quote?${q}`)).body).toMatchObject({ bookable: true, priceCents: 500 });

    // Someone who is hosting has to switch back before they can book, even right through the API.
    const wanted = { spaceSlug: slug, roomId, startsAt: at(day(), 15), endsAt: at(day(), 16), seats: 1 };
    const refused = await call(postBooking, "POST", "/bookings", { as: "lister", body: wanted });
    expect(refused.status).toBe(403);
    expect(refused.body.error.details).toEqual({ switchTo: "booking" });
    await call(patchMe, "PATCH", "/me", { as: "lister", body: { mode: "booking" } });
    const allowed = await call(postBooking, "POST", "/bookings", { as: "lister", body: wanted });
    expect(allowed.status).toBe(201);
    await db.execute(sql`delete from bookings where id = ${allowed.body.id}`);

    const booked = await call(postBooking, "POST", "/bookings", {
      as: "member",
      headers: { "idempotency-key": `${tag}-first-try` },
      body: { spaceSlug: slug, roomId, startsAt: at(day(), 10), endsAt: at(day(), 11), seats: 1, resourceIds: [seatIds[1]] },
    });
    expect(booked.status).toBe(201);
    expect(booked.body).toMatchObject({ status: "confirmed", priceCents: 500 });
    bookingId = booked.body.id;

    // Sending it again with the same key gives back the same booking.
    const again = await call(postBooking, "POST", "/bookings", { as: "member", headers: { "idempotency-key": `${tag}-first-try` }, body: { spaceSlug: slug, roomId, startsAt: at(day(), 10), endsAt: at(day(), 11), seats: 1, resourceIds: [seatIds[1]] } });
    expect(again.body.id).toBe(bookingId);

    const map = await call(getSeats, "GET", `/spaces/${slug}/rooms/${roomId}/seats?startsAt=${at(day(), 10).toISOString()}&endsAt=${at(day(), 11).toISOString()}`, { params: { slug, roomId } });
    expect(map.body.seats.filter((s: { free: boolean }) => !s.free).map((s: { id: string }) => s.id)).toEqual([seatIds[1]]);

    const taken = await call(postBooking, "POST", "/bookings", { as: "admin", body: { spaceSlug: slug, roomId, startsAt: at(day(), 10), endsAt: at(day(), 11), seats: 1, resourceIds: [seatIds[1]] }, headers: { "idempotency-key": `${tag}-second` } });
    expect(taken.status).toBe(409);
  });

  it("shows the booking to the member and the owner, and to nobody else", async () => {
    expect((await call(getBooking_, "GET", "/bookings", { as: "member" })).body.items[0]).toMatchObject({ id: bookingId, spaceSlug: slug, roomType: "shared_lounge", reviewed: false });
    const studio = await call(studioBookings, "GET", `/studio/spaces/${slug}/bookings?date=${day()}`, { as: "lister", params: { slug } });
    expect(studio.body.items.map((b: { id: string }) => b.id)).toEqual([bookingId]);
    expect((await call(studioBookings, "GET", `/studio/spaces/${slug}/bookings?date=${day()}`, { as: "member", params: { slug } })).status).toBe(404);
    expect((await call(cancel, "POST", `/bookings/${bookingId}/cancel`, { as: "admin", params: { id: bookingId } })).status).toBe(200);
    // The admin may cancel anything; the seat is free again for a new booking.
    const rebooked = await call(postBooking, "POST", "/bookings", { as: "member", headers: { "idempotency-key": `${tag}-third` }, body: { spaceSlug: slug, roomId, startsAt: at(day(), 10), endsAt: at(day(), 11), seats: 1 } });
    expect(rebooked.status).toBe(201);
    bookingId = rebooked.body.id;
    expect((await call(decide, "POST", `/bookings/${bookingId}/decision`, { as: "member", params: { id: bookingId }, body: { action: "confirm" } })).status).toBe(403);
  });

  it("lets the member review once the visit is over, and the review shows on the space", async () => {
    expect((await call(postReview, "POST", `/bookings/${bookingId}/review`, { as: "member", params: { id: bookingId }, body: { rating: 5 } })).status).toBe(409);
    await db.execute(sql`update bookings set starts_at = now() - interval '3 hours', ends_at = now() - interval '2 hours' where id = ${bookingId}`);
    const review = await call(postReview, "POST", `/bookings/${bookingId}/review`, { as: "member", params: { id: bookingId }, body: { rating: 5, body: "Quiet and bright", quiet: 5 } });
    expect(review.status).toBe(201);
    const shown = await call(getReviews, "GET", `/spaces/${slug}/reviews`, { params: { slug } });
    expect(shown.body.summary).toMatchObject({ count: 1, average: 5, scores: { quiet: 5, internet: null } });
    expect(shown.body.items[0]).toMatchObject({ body: "Quiet and bright", author: "Flow m.", room: { type: "shared_lounge" } });
  });

  it("has told the owner about it along the way", async () => {
    const types = (await call(getNotifications, "GET", "/me/notifications", { as: "lister" })).body.items.map((n: { type: string }) => n.type);
    expect(types).toEqual(expect.arrayContaining(["space.approved", "review.added"]));
  });
});
