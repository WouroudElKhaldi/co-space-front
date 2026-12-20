import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import { notFound } from "@/lib/errors";
import type { SessionUser } from "@/lib/http";
import { listSpaces } from "@/features/spaces/service";
import type { ListSpacesQuery } from "@/features/spaces/schema";

async function approvedSpaceId(slug: string) {
  const [space] = await db.select({ id: s.spaces.id }).from(s.spaces).where(and(eq(s.spaces.slug, slug), eq(s.spaces.status, "approved")));
  // A space that is not approved looks like one that does not exist.
  if (!space) throw notFound("Space not found");
  return space.id;
}

/** Saving twice is fine. */
export async function saveSpace(user: SessionUser, slug: string) {
  const spaceId = await approvedSpaceId(slug);
  await db.insert(s.savedSpaces).values({ userId: user.id, spaceId }).onConflictDoNothing();
  return { saved: true };
}

/** Removing something that was not saved is fine too. */
export async function unsaveSpace(user: SessionUser, slug: string) {
  const [space] = await db.select({ id: s.spaces.id }).from(s.spaces).where(eq(s.spaces.slug, slug));
  if (space) await db.delete(s.savedSpaces).where(and(eq(s.savedSpaces.userId, user.id), eq(s.savedSpaces.spaceId, space.id)));
  return { saved: false };
}

/** My saved spaces as the same cards the spaces list shows (spaces that are no longer approved are left out). */
export const listSaved = (user: SessionUser, query: ListSpacesQuery) => listSpaces({ ...query, savedBy: user.id });

/** Just the slugs, so any page can fill in its hearts with one call. */
export async function savedSlugs(user: SessionUser) {
  const rows = await db
    .select({ slug: s.spaces.slug })
    .from(s.savedSpaces)
    .innerJoin(s.spaces, eq(s.spaces.id, s.savedSpaces.spaceId))
    .where(and(eq(s.savedSpaces.userId, user.id), eq(s.spaces.status, "approved")))
    .orderBy(asc(s.spaces.slug));
  return { slugs: rows.map((r) => r.slug) };
}
