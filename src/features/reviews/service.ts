import { z } from "zod";
import { db } from "@/db/client";
import { isUniqueViolation } from "@/db/errors";
import { writeAudit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";
import { decodeCursor, encodeCursor, type SessionUser } from "@/lib/http";
import * as s from "@/db/schema";
import * as spaces from "@/features/spaces/repository";
import { canViewSpace } from "@/features/spaces/policy";
import * as repo from "./repository";
import type { CreateReviewBody, UpdateReviewBody } from "./schema";

type Row = NonNullable<Awaited<ReturnType<typeof repo.findReview>>>;

const present = (r: Row | Awaited<ReturnType<typeof repo.insertReview>>) => ({
  id: r.id,
  bookingId: r.bookingId,
  rating: r.rating,
  body: r.body,
  scores: { internet: r.internet, quiet: r.quiet, daylight: r.daylight, coffee: r.coffee },
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
});

const scoresOf = (b: Partial<CreateReviewBody>) => ({
  ...(b.internet !== undefined ? { internet: b.internet } : {}),
  ...(b.quiet !== undefined ? { quiet: b.quiet } : {}),
  ...(b.daylight !== undefined ? { daylight: b.daylight } : {}),
  ...(b.coffee !== undefined ? { coffee: b.coffee } : {}),
});

/** Only the person who booked can review, once the booking is confirmed and over, and only once per booking. */
export async function createReview(input: { user: SessionUser; bookingId: string; body: CreateReviewBody; now?: Date }) {
  const now = input.now ?? new Date();
  const booking = await repo.bookingForReview(db, input.bookingId);
  // Someone else's booking looks like one that does not exist.
  if (!booking || booking.userId !== input.user.id) throw notFound("Booking not found");
  if (booking.status !== "confirmed") throw conflict("Only a confirmed booking can be reviewed");
  if (booking.endsAt > now) throw conflict("You can review once the booking is over");
  try {
    return await db.transaction(async (tx) => {
      const review = await repo.insertReview(tx, { userId: input.user.id, spaceId: booking.spaceId, bookingId: booking.id, rating: input.body.rating, body: input.body.body, ...scoresOf(input.body) });
      await tx.insert(s.notifications).values({ userId: booking.ownerId, type: "review.added", title: "New review", body: `${input.body.rating} / 5`, data: { reviewId: review.id, spaceSlug: booking.spaceSlug } });
      await writeAudit(tx, { actorId: input.user.id, action: "review.added", entity: "review", entityId: review.id });
      return present(review);
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("You already reviewed this booking");
    throw error;
  }
}

export async function updateReview(input: { user: SessionUser; id: string; body: UpdateReviewBody }) {
  const review = await repo.findReview(db, input.id);
  if (!review || review.userId !== input.user.id) throw notFound("Review not found");
  const { rating, body, ...rest } = input.body;
  const updated = await repo.updateReview(db, input.id, { ...(rating !== undefined ? { rating } : {}), ...(body !== undefined ? { body } : {}), ...scoresOf(rest) });
  return present(updated);
}

/** The author can take a review down; so can an admin. */
export async function deleteReview(input: { user: SessionUser; id: string }) {
  const review = await repo.findReview(db, input.id);
  if (!review) throw notFound("Review not found");
  if (review.userId !== input.user.id && input.user.role !== "admin") throw notFound("Review not found");
  await db.transaction(async (tx) => {
    await repo.deleteReview(tx, input.id);
    await writeAudit(tx, { actorId: input.user.id, action: "review.removed", entity: "review", entityId: input.id });
  });
  return { removed: true };
}

const round1 = (n: string | number | null) => (n === null ? null : Math.round(Number(n) * 10) / 10);
const cursorSchema = z.object({ createdAt: z.string(), id: z.string() });

/** The first name and the first letter of the last: enough to be a person, not enough to find them. */
const shortName = (name: string) => {
  if (name === "Deleted user") return name;
  const [first = "", ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${[...last][0]}.` : first;
};

export async function listSpaceReviews(input: { slug: string; viewer: SessionUser | null; query: { limit: number; cursor?: string } }) {
  const space = await spaces.findBySlug(input.slug);
  if (!space || !canViewSpace(input.viewer, space)) throw notFound("Space not found");
  const after = decodeCursor(input.query.cursor, cursorSchema);
  const [rows, { totals, spread }] = await Promise.all([repo.listForSpace(db, space.id, input.query.limit, after), repo.summary(db, space.id)]);
  const page = rows.slice(0, input.query.limit);
  const last = page.at(-1);
  return {
    summary: {
      count: totals.count,
      average: round1(totals.average) ?? 0,
      scores: { internet: round1(totals.internet), quiet: round1(totals.quiet), daylight: round1(totals.daylight), coffee: round1(totals.coffee) },
      spread: Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, spread.find((x) => x.rating === n)?.n ?? 0])),
    },
    items: page.map((r) => ({
      ...present(r),
      author: shortName(r.authorName),
      room: { id: r.roomId, nameEn: r.roomNameEn, nameAr: r.roomNameAr, type: r.roomType },
    })),
    nextCursor: rows.length > input.query.limit && last ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id }) : null,
  };
}

export async function myReviewable(user: SessionUser, now = new Date()) {
  return { items: await repo.reviewableFor(db, user.id, now) };
}

