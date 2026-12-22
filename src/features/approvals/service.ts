import { and, asc, count, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import { spaceDecisionEmail } from "@/emails/space";
import { writeAudit } from "@/lib/audit";
import { sendEmailInBackground } from "@/lib/email";
import { conflict, notFound } from "@/lib/errors";
import { decodeCursor, encodeCursor, pageQuery, type SessionUser } from "@/lib/http";

const statuses = ["pending", "approved", "rejected", "archived"] as const;

export const listSpacesAdminQuery = pageQuery.extend({ status: z.enum(statuses).default("pending") });
export const decisionBody = z
  .object({ action: z.enum(["approve", "reject", "archive"]), note: z.string().trim().max(500).optional() })
  .strict()
  .refine((b) => b.action !== "reject" || (b.note && b.note.length >= 3), { message: "Say why, so the owner knows what to change", path: ["note"] });

const cursorSchema = z.object({ createdAt: z.string(), id: z.string() });

function requireAdmin(user: SessionUser) {
  // Anyone else gets the answer they would get for a page that does not exist.
  if (user.role !== "admin") throw notFound("Not found");
}

/** Spaces by status, oldest first so the longest waiting is on top. */
export async function listSpacesForAdmin(input: { user: SessionUser; query: { status: (typeof statuses)[number]; limit: number; cursor?: string } }) {
  requireAdmin(input.user);
  const after = decodeCursor(input.query.cursor, cursorSchema);
  const rows = await db
    .select({
      id: s.spaces.id,
      slug: s.spaces.slug,
      status: s.spaces.status,
      reviewNote: s.spaces.reviewNote,
      createdAt: s.spaces.createdAt,
      address: s.spaces.address,
      name: s.spaceTranslations.name,
      citySlug: s.cities.slug,
      cityNameEn: s.cities.nameEn,
      ownerName: s.user.name,
      ownerEmail: s.user.email,
      rooms: sql<number>`(select count(*)::int from rooms r join floors f on f.id = r.floor_id where f.space_id = ${s.spaces.id} and r.active)`,
    })
    .from(s.spaces)
    .innerJoin(s.user, eq(s.user.id, s.spaces.ownerId))
    .innerJoin(s.cities, eq(s.cities.id, s.spaces.cityId))
    .leftJoin(s.spaceTranslations, and(eq(s.spaceTranslations.spaceId, s.spaces.id), eq(s.spaceTranslations.locale, "en")))
    .where(
      and(
        eq(s.spaces.status, input.query.status),
        after ? sql`(${s.spaces.createdAt}, ${s.spaces.id}) > (${new Date(after.createdAt)}, ${after.id})` : undefined,
      ),
    )
    .orderBy(asc(s.spaces.createdAt), asc(s.spaces.id))
    .limit(input.query.limit + 1);
  const page = rows.slice(0, input.query.limit);
  const last = page.at(-1);
  const [{ n: waiting }] = (await db.select({ n: count() }).from(s.spaces).where(eq(s.spaces.status, "pending"))) as [{ n: number }];
  return {
    waiting,
    items: page.map(({ id: _id, name, citySlug, cityNameEn, ...r }) => ({ ...r, name: name ?? r.slug, city: { slug: citySlug, nameEn: cityNameEn } })),
    nextCursor: rows.length > input.query.limit && last ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id }) : null,
  };
}

const allowed: Record<"approve" | "reject" | "archive", (typeof statuses)[number][]> = {
  approve: ["pending", "rejected", "archived"],
  reject: ["pending"],
  archive: ["approved"],
};
const becomes = { approve: "approved", reject: "rejected", archive: "archived" } as const;

/**
 * An admin's answer. Approving makes the space public and turns its owner into an owner (an admin stays an admin).
 * Taking a space down is refused while people still have bookings coming up there.
 */
export async function decideSpace(input: { user: SessionUser; slug: string; body: z.infer<typeof decisionBody>; now?: Date }) {
  requireAdmin(input.user);
  const now = input.now ?? new Date();
  const { action, note } = input.body;
  const result = await db.transaction(async (tx) => {
    const [space] = await tx
      .select({ id: s.spaces.id, ownerId: s.spaces.ownerId, status: s.spaces.status, ownerEmail: s.user.email, ownerLocale: s.user.locale, name: s.spaceTranslations.name })
      .from(s.spaces)
      .innerJoin(s.user, eq(s.user.id, s.spaces.ownerId))
      .leftJoin(s.spaceTranslations, and(eq(s.spaceTranslations.spaceId, s.spaces.id), eq(s.spaceTranslations.locale, "en")))
      .where(eq(s.spaces.slug, input.slug))
      .for("update", { of: s.spaces });
    if (!space || space.status === "draft") throw notFound("Space not found");
    if (!allowed[action].includes(space.status)) throw conflict(`A space that is ${space.status} cannot be ${becomes[action]}`);

    if (action === "archive") {
      const [coming] = await tx
        .select({ n: count() })
        .from(s.bookings)
        .where(and(eq(s.bookings.spaceId, space.id), inArray(s.bookings.status, ["held", "confirmed"]), gt(s.bookings.endsAt, now)));
      if (coming!.n > 0) throw conflict(`${coming!.n} bookings are still coming up there`, { bookings: coming!.n });
    }

    await tx.update(s.spaces).set({ status: becomes[action], reviewNote: action === "reject" ? note! : null, updatedAt: now }).where(eq(s.spaces.id, space.id));
    if (action === "approve") {
      await tx.update(s.user).set({ role: "owner", updatedAt: now }).where(and(eq(s.user.id, space.ownerId), eq(s.user.role, "member")));
    }
    const title = { approve: "Your space is live", reject: "Your space needs changes", archive: "Your space was taken down" }[action];
    await tx.insert(s.notifications).values({ userId: space.ownerId, type: `space.${becomes[action]}`, title, body: note ?? "", data: { spaceSlug: input.slug } });
    await writeAudit(tx, { actorId: input.user.id, action: `space.${becomes[action]}`, entity: "space", entityId: space.id, data: note ? { note } : {} });
    return { space, status: becomes[action] };
  });

  sendEmailInBackground(spaceDecisionEmail({ kind: result.status === "approved" ? "approved" : result.status === "rejected" ? "rejected" : "archived", to: result.space.ownerEmail, locale: result.space.ownerLocale, spaceName: result.space.name ?? input.slug, note }));
  return { slug: input.slug, status: result.status };
}

