import { and, avg, count, desc, eq, lt, or, sql, notExists } from "drizzle-orm";
import { db } from "@/db/client";
import * as s from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Executor = typeof db | Tx;

export const bookingForReview = async (ex: Executor, id: string) => {
  const [row] = await ex
    .select({ id: s.bookings.id, userId: s.bookings.userId, spaceId: s.bookings.spaceId, roomId: s.bookings.roomId, status: s.bookings.status, endsAt: s.bookings.endsAt, ownerId: s.spaces.ownerId, spaceSlug: s.spaces.slug })
    .from(s.bookings)
    .innerJoin(s.spaces, eq(s.spaces.id, s.bookings.spaceId))
    .where(eq(s.bookings.id, id));
  return row ?? null;
};

export const reviewColumns = {
  id: s.reviews.id,
  userId: s.reviews.userId,
  spaceId: s.reviews.spaceId,
  bookingId: s.reviews.bookingId,
  rating: s.reviews.rating,
  body: s.reviews.body,
  internet: s.reviews.internet,
  quiet: s.reviews.quiet,
  daylight: s.reviews.daylight,
  coffee: s.reviews.coffee,
  createdAt: s.reviews.createdAt,
  updatedAt: s.reviews.updatedAt,
};

export const findReview = async (ex: Executor, id: string) => {
  const [row] = await ex
    .select({ ...reviewColumns, spaceSlug: s.spaces.slug })
    .from(s.reviews)
    .innerJoin(s.spaces, eq(s.spaces.id, s.reviews.spaceId))
    .where(eq(s.reviews.id, id));
  return row ?? null;
};

export const insertReview = async (ex: Executor, v: typeof s.reviews.$inferInsert) => {
  const [row] = await ex.insert(s.reviews).values(v).returning(reviewColumns);
  return row!;
};

export const updateReview = async (ex: Executor, id: string, v: Partial<typeof s.reviews.$inferInsert>) => {
  const [row] = await ex.update(s.reviews).set({ ...v, updatedAt: new Date() }).where(eq(s.reviews.id, id)).returning(reviewColumns);
  return row!;
};

export const deleteReview = (ex: Executor, id: string) => ex.delete(s.reviews).where(eq(s.reviews.id, id));

/** Reviews of a space, newest first, with the room that was booked. */
export const listForSpace = (ex: Executor, spaceId: string, limit: number, after?: { createdAt: string; id: string }) =>
  ex
    .select({
      ...reviewColumns,
      authorName: s.user.name,
      roomId: s.bookings.roomId,
      roomNameEn: s.rooms.nameEn,
      roomNameAr: s.rooms.nameAr,
      roomType: s.rooms.type,
    })
    .from(s.reviews)
    .innerJoin(s.user, eq(s.user.id, s.reviews.userId))
    .innerJoin(s.bookings, eq(s.bookings.id, s.reviews.bookingId))
    .innerJoin(s.rooms, eq(s.rooms.id, s.bookings.roomId))
    .where(and(eq(s.reviews.spaceId, spaceId), after ? or(lt(s.reviews.createdAt, new Date(after.createdAt)), and(eq(s.reviews.createdAt, new Date(after.createdAt)), lt(s.reviews.id, after.id))) : undefined))
    .orderBy(desc(s.reviews.createdAt), desc(s.reviews.id))
    .limit(limit + 1);

export async function summary(ex: Executor, spaceId: string) {
  const [totals] = await ex
    .select({
      count: count(),
      average: avg(s.reviews.rating),
      internet: avg(s.reviews.internet),
      quiet: avg(s.reviews.quiet),
      daylight: avg(s.reviews.daylight),
      coffee: avg(s.reviews.coffee),
    })
    .from(s.reviews)
    .where(eq(s.reviews.spaceId, spaceId));
  const spread = await ex.select({ rating: s.reviews.rating, n: count() }).from(s.reviews).where(eq(s.reviews.spaceId, spaceId)).groupBy(s.reviews.rating);
  return { totals: totals!, spread };
}

/** Finished bookings of mine that I have not reviewed yet. */
export const reviewableFor = (ex: Executor, userId: string, now: Date) =>
  ex
    .select({
      bookingId: s.bookings.id,
      spaceSlug: s.spaces.slug,
      spaceName: s.spaceTranslations.name,
      roomId: s.bookings.roomId,
      roomNameEn: s.rooms.nameEn,
      roomNameAr: s.rooms.nameAr,
      startsAt: s.bookings.startsAt,
      endsAt: s.bookings.endsAt,
    })
    .from(s.bookings)
    .innerJoin(s.spaces, eq(s.spaces.id, s.bookings.spaceId))
    .innerJoin(s.rooms, eq(s.rooms.id, s.bookings.roomId))
    .leftJoin(s.spaceTranslations, and(eq(s.spaceTranslations.spaceId, s.spaces.id), eq(s.spaceTranslations.locale, "en")))
    .where(
      and(
        eq(s.bookings.userId, userId),
        eq(s.bookings.status, "confirmed"),
        lt(s.bookings.endsAt, now),
        notExists(ex.select({ one: sql`1` }).from(s.reviews).where(eq(s.reviews.bookingId, s.bookings.id))),
      ),
    )
    .orderBy(desc(s.bookings.endsAt))
    .limit(50);

