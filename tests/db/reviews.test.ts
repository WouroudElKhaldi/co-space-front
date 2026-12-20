import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { cancelBooking, createBooking, decideBooking } from "@/features/bookings/service";
import { createReviewBody } from "@/features/reviews/schema";
import { createReview, deleteReview, listSpaceReviews, myReviewable, updateReview } from "@/features/reviews/service";
import { at, dayFromNow, makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
});
afterAll(() => f.cleanup());

let next = 2;
const book = (roomId = f.meeting.id, user = f.users.member) => {
  const day = dayFromNow(next++);
  return createBooking({ user, body: { spaceSlug: f.slug, roomId, startsAt: at(day, 10), endsAt: at(day, 11), seats: 1, unit: "hour" } });
};
const after = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000); // a time when every test booking is over
const review = (body: Record<string, unknown>, bookingId: string, user = f.users.member, now = after) => createReview({ user, bookingId, body: createReviewBody.parse(body), now });

describe("writing a review", () => {
  it("lets the person who booked review once it is over, with optional scores, and tells the owner", async () => {
    const b = await book();
    const r = await review({ rating: 5, body: " Great desks ", internet: 4, coffee: 5 }, b.id);
    expect(r).toMatchObject({ bookingId: b.id, rating: 5, body: "Great desks", scores: { internet: 4, quiet: null, daylight: null, coffee: 5 } });
    const note = await db.execute(sql`select type, data from notifications where user_id = ${f.users.owner.id} and type = 'review.added'`);
    expect(note.rows.length).toBeGreaterThanOrEqual(1);
  });

  it("refuses a second review of the same booking, a booking that is not over, and one that is not confirmed", async () => {
    const done = await book(f.lounge.id);
    await review({ rating: 4 }, done.id);
    await expect(review({ rating: 3 }, done.id)).rejects.toMatchObject({ code: "CONFLICT" });

    const future = await book(f.lounge.id);
    await expect(review({ rating: 3 }, future.id, f.users.member, new Date())).rejects.toMatchObject({ code: "CONFLICT" });

    const cancelled = await book(f.lounge.id);
    await cancelBooking({ user: f.users.member, id: cancelled.id });
    await expect(review({ rating: 3 }, cancelled.id)).rejects.toMatchObject({ code: "CONFLICT" });

    const waiting = await book(f.hall.id);
    expect(waiting.status).toBe("held");
    await expect(review({ rating: 3 }, waiting.id)).rejects.toMatchObject({ code: "CONFLICT" });
    await decideBooking({ user: f.users.owner, id: waiting.id, action: "confirm" });
    await expect(review({ rating: 3 }, waiting.id)).resolves.toMatchObject({ rating: 3 });
  });

  it("does not let someone else review it, and does not reveal that it exists", async () => {
    const b = await book(f.meeting.id);
    await expect(review({ rating: 1 }, b.id, f.users.otherMember)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(review({ rating: 1 }, b.id, f.users.owner)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("checks the numbers and refuses unknown fields", () => {
    for (const bad of [{ rating: 0 }, { rating: 6 }, { rating: 2.5 }, { rating: 3, internet: 9 }, { rating: 3, coffee: 0 }, { rating: 3, role: "admin" }, { rating: 3, body: "x".repeat(1001) }]) {
      expect(createReviewBody.safeParse(bad).success).toBe(false);
    }
    expect(createReviewBody.safeParse({ rating: 3, quiet: null }).success).toBe(true);
  });

  it("lists the finished bookings that still wait for a review", async () => {
    const b = await book(f.meeting.id, f.users.otherMember);
    expect((await myReviewable(f.users.otherMember, after)).items.map((i) => i.bookingId)).toContain(b.id);
    expect((await myReviewable(f.users.otherMember, new Date())).items.map((i) => i.bookingId)).not.toContain(b.id);
    await review({ rating: 2 }, b.id, f.users.otherMember);
    expect((await myReviewable(f.users.otherMember, after)).items.map((i) => i.bookingId)).not.toContain(b.id);
  });
});

describe("reading, changing and removing reviews", () => {
  it("lists reviews newest first with the room booked, a short author name, and a summary with the scores", async () => {
    const res = await listSpaceReviews({ slug: f.slug, viewer: null, query: { limit: 50 } });
    expect(res.summary.count).toBe(res.items.length);
    expect(res.items.length).toBeGreaterThanOrEqual(4);
    expect(res.summary.scores).toMatchObject({ internet: 4, coffee: 5, quiet: null, daylight: null });
    expect(Object.values(res.summary.spread).reduce((a, b) => a + b, 0)).toBe(res.summary.count);
    expect(res.items[0]!.room).toMatchObject({ nameEn: expect.any(String), type: expect.any(String) });
    const times = res.items.map((i) => i.createdAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(res.items[0]).not.toHaveProperty("userId");
    expect(res.items.every((i) => !i.author.includes("@"))).toBe(true);
  });

  it("shortens names to a first name and the first letter of the last", async () => {
    await db.execute(sql`update "user" set name = 'Lina Maria Khoury' where id = ${f.users.otherMember.id}`);
    const res = await listSpaceReviews({ slug: f.slug, viewer: null, query: { limit: 50 } });
    expect(res.items.map((i) => i.author)).toContain("Lina K.");
  });

  it("pages with a cursor", async () => {
    const first = await listSpaceReviews({ slug: f.slug, viewer: null, query: { limit: 2 } });
    expect(first.items).toHaveLength(2);
    const second = await listSpaceReviews({ slug: f.slug, viewer: null, query: { limit: 2, cursor: first.nextCursor! } });
    expect(second.items.every((i) => !first.items.some((x) => x.id === i.id))).toBe(true);
  });

  it("hides reviews of a space that is not approved", async () => {
    await expect(listSpaceReviews({ slug: f.pendingSlug, viewer: null, query: { limit: 5 } })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(listSpaceReviews({ slug: f.pendingSlug, viewer: f.users.owner, query: { limit: 5 } })).resolves.toMatchObject({ items: [] });
  });

  it("changes the average that shows on the space", async () => {
    const { getSpaceDetail } = await import("@/features/spaces/service");
    const detail = await getSpaceDetail(f.slug, null);
    const res = await listSpaceReviews({ slug: f.slug, viewer: null, query: { limit: 1 } });
    expect(detail.rating).toMatchObject({ average: res.summary.average, count: res.summary.count });
  });

  it("lets the author edit and clear scores, and nobody else", async () => {
    const b = await book(f.lounge.id);
    const r = await review({ rating: 3, quiet: 2 }, b.id);
    expect(await updateReview({ user: f.users.member, id: r.id, body: { rating: 4, quiet: null, daylight: 5 } })).toMatchObject({ rating: 4, scores: { quiet: null, daylight: 5 } });
    await expect(updateReview({ user: f.users.otherMember, id: r.id, body: { rating: 1 } })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(updateReview({ user: f.users.owner, id: r.id, body: { rating: 1 } })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("lets the author or an admin remove one, and then the booking can be reviewed again", async () => {
    const b = await book(f.lounge.id);
    const r = await review({ rating: 1 }, b.id);
    await expect(deleteReview({ user: f.users.otherMember, id: r.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteReview({ user: f.users.owner, id: r.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await deleteReview({ user: f.users.admin, id: r.id })).toEqual({ removed: true });
    await expect(review({ rating: 5 }, b.id)).resolves.toMatchObject({ rating: 5 });
  });
});
