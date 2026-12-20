import { and, desc, eq, isNull, lt, or, type SQL } from "drizzle-orm";
import { db } from "@/db/client";
import * as s from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Executor = typeof db | Tx;

export const spaceBySlug = async (ex: Executor, slug: string) => {
  const [row] = await ex
    .select({ id: s.spaces.id, ownerId: s.spaces.ownerId, status: s.spaces.status, nameEn: s.spaceTranslations.name, ownerEmail: s.user.email })
    .from(s.spaces)
    .innerJoin(s.user, eq(s.user.id, s.spaces.ownerId))
    .leftJoin(s.spaceTranslations, and(eq(s.spaceTranslations.spaceId, s.spaces.id), eq(s.spaceTranslations.locale, "en")))
    .where(eq(s.spaces.slug, slug));
  return row ?? null;
};

export const insertEnquiry = async (ex: Executor, v: typeof s.enquiries.$inferInsert) => {
  const [row] = await ex.insert(s.enquiries).values(v).returning();
  return row!;
};

const columns = {
  id: s.enquiries.id,
  kind: s.enquiries.kind,
  topic: s.enquiries.topic,
  spaceId: s.enquiries.spaceId,
  name: s.enquiries.name,
  email: s.enquiries.email,
  message: s.enquiries.message,
  extra: s.enquiries.extra,
  status: s.enquiries.status,
  createdAt: s.enquiries.createdAt,
};

export const listFor = (ex: Executor, where: SQL | undefined, status: string | undefined, limit: number, cursor?: { createdAt: Date; id: string }) =>
  ex
    .select({ ...columns, spaceSlug: s.spaces.slug })
    .from(s.enquiries)
    .leftJoin(s.spaces, eq(s.spaces.id, s.enquiries.spaceId))
    .where(
      and(
        where,
        status ? eq(s.enquiries.status, status as "new") : undefined,
        cursor ? or(lt(s.enquiries.createdAt, cursor.createdAt), and(eq(s.enquiries.createdAt, cursor.createdAt), lt(s.enquiries.id, cursor.id))) : undefined,
      ),
    )
    .orderBy(desc(s.enquiries.createdAt), desc(s.enquiries.id))
    .limit(limit + 1);

export const noSpace = isNull(s.enquiries.spaceId);

export const withOwner = async (ex: Executor, id: string) => {
  const [row] = await ex
    .select({ id: s.enquiries.id, status: s.enquiries.status, spaceId: s.enquiries.spaceId, ownerId: s.spaces.ownerId })
    .from(s.enquiries)
    .leftJoin(s.spaces, eq(s.spaces.id, s.enquiries.spaceId))
    .where(eq(s.enquiries.id, id));
  return row ?? null;
};

export const setStatus = async (ex: Executor, id: string, status: "new" | "answered" | "closed") => {
  const [row] = await ex.update(s.enquiries).set({ status }).where(eq(s.enquiries.id, id)).returning({ id: s.enquiries.id, status: s.enquiries.status });
  return row!;
};
