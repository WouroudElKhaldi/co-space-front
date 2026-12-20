import { randomBytes } from "node:crypto";
import { and, count, desc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { isUniqueViolation } from "@/db/errors";
import * as s from "@/db/schema";
import { canManageSpace } from "@/features/spaces/policy";
import { writeAudit } from "@/lib/audit";
import { conflict, invalid, notFound } from "@/lib/errors";
import type { SessionUser } from "@/lib/http";
import type { CreateSpaceBody, UpdateSpaceBody } from "./schema";

const MAX_WAITING = 5;

const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function replaceHours(tx: Tx, spaceId: string, hours: { weekday: number; opensAt: string; closesAt: string }[]) {
  await tx.delete(s.openingHours).where(eq(s.openingHours.spaceId, spaceId));
  if (hours.length) await tx.insert(s.openingHours).values(hours.map((h) => ({ spaceId, ...h })));
}

async function upsertTranslation(tx: Tx, spaceId: string, locale: "en" | "ar", v: { name?: string; description?: string }) {
  if (v.name === undefined && v.description === undefined) return;
  const [existing] = await tx.select({ id: s.spaceTranslations.id }).from(s.spaceTranslations).where(and(eq(s.spaceTranslations.spaceId, spaceId), eq(s.spaceTranslations.locale, locale)));
  if (existing) await tx.update(s.spaceTranslations).set({ ...(v.name !== undefined ? { name: v.name } : {}), ...(v.description !== undefined ? { description: v.description } : {}) }).where(eq(s.spaceTranslations.id, existing.id));
  else await tx.insert(s.spaceTranslations).values({ spaceId, locale, name: v.name ?? "", description: v.description ?? "" });
}

/** Anyone signed in can list a space. It waits as "pending" until an admin approves it. */
export async function createSpace(input: { user: SessionUser; body: CreateSpaceBody }) {
  const { user, body } = input;
  const [city] = await db.select({ id: s.cities.id }).from(s.cities).where(eq(s.cities.slug, body.citySlug));
  if (!city) throw invalid("Unknown city", { field: "citySlug" });
  const [waiting] = await db.select({ n: count() }).from(s.spaces).where(and(eq(s.spaces.ownerId, user.id), eq(s.spaces.status, "pending")));
  if (waiting!.n >= MAX_WAITING) throw conflict(`You already have ${MAX_WAITING} spaces waiting for approval`);

  const base = slugify(body.name) || "space";
  for (let attempt = 0; attempt < 5; attempt++) {
    // The plain name first; if it is taken, a short random ending.
    const slug = attempt === 0 ? base : `${base}-${randomBytes(2).toString("hex")}`;
    try {
      return await db.transaction(async (tx) => {
        const [space] = await tx
          .insert(s.spaces)
          .values({ ownerId: user.id, cityId: city.id, slug, address: body.address, lat: body.lat, lng: body.lng, phone: body.phone ?? null, email: body.email ?? null, bookingMode: body.bookingMode })
          .returning({ id: s.spaces.id, slug: s.spaces.slug, status: s.spaces.status });
        await upsertTranslation(tx, space!.id, "en", { name: body.name, description: body.description });
        await upsertTranslation(tx, space!.id, "ar", { name: body.nameAr, description: body.descriptionAr });
        if (body.openingHours) await replaceHours(tx, space!.id, body.openingHours);
        await writeAudit(tx, { actorId: user.id, action: "space.submitted", entity: "space", entityId: space!.id });
        return { slug: space!.slug, status: space!.status };
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw conflict("Could not find a free address for that name, try another name");
}

async function mine(user: SessionUser, slug: string) {
  const [space] = await db.select({ id: s.spaces.id, ownerId: s.spaces.ownerId, status: s.spaces.status }).from(s.spaces).where(eq(s.spaces.slug, slug));
  // A space you may not manage looks exactly like one that does not exist.
  if (!space || !canManageSpace(user, space)) throw notFound("Space not found");
  return space;
}

export async function updateSpace(input: { user: SessionUser; slug: string; body: UpdateSpaceBody }) {
  const space = await mine(input.user, input.slug);
  const { name, nameAr, description, descriptionAr, openingHours, ...columns } = input.body;
  await db.transaction(async (tx) => {
    if (Object.keys(columns).length) {
      await tx.update(s.spaces).set({ ...columns, updatedAt: new Date() }).where(eq(s.spaces.id, space.id));
    }
    await upsertTranslation(tx, space.id, "en", { name, description });
    await upsertTranslation(tx, space.id, "ar", { name: nameAr, description: descriptionAr });
    if (openingHours) await replaceHours(tx, space.id, openingHours);
    await writeAudit(tx, { actorId: input.user.id, action: "space.updated", entity: "space", entityId: space.id, data: { fields: Object.keys(input.body) } });
  });
  return { slug: input.slug, status: space.status };
}

/** A turned-down space goes back to the queue after the owner has worked on it. */
export async function resubmitSpace(input: { user: SessionUser; slug: string }) {
  const space = await mine(input.user, input.slug);
  if (space.status !== "rejected") throw conflict("Only a space that was turned down can be sent again");
  await db.transaction(async (tx) => {
    await tx.update(s.spaces).set({ status: "pending", reviewNote: null, updatedAt: new Date() }).where(and(eq(s.spaces.id, space.id), eq(s.spaces.status, "rejected")));
    await writeAudit(tx, { actorId: input.user.id, action: "space.resubmitted", entity: "space", entityId: space.id });
  });
  return { slug: input.slug, status: "pending" as const };
}

/** The spaces I listed, whatever their status. */
export async function mySpaces(user: SessionUser) {
  const rows = await db
    .select({
      slug: s.spaces.slug,
      status: s.spaces.status,
      reviewNote: s.spaces.reviewNote,
      createdAt: s.spaces.createdAt,
      citySlug: s.cities.slug,
      cityNameEn: s.cities.nameEn,
      cityNameAr: s.cities.nameAr,
      name: s.spaceTranslations.name,
    })
    .from(s.spaces)
    .innerJoin(s.cities, eq(s.cities.id, s.spaces.cityId))
    .leftJoin(s.spaceTranslations, and(eq(s.spaceTranslations.spaceId, s.spaces.id), eq(s.spaceTranslations.locale, "en")))
    .where(eq(s.spaces.ownerId, user.id))
    .orderBy(desc(s.spaces.createdAt));
  return { items: rows.map(({ citySlug, cityNameEn, cityNameAr, name, ...r }) => ({ ...r, name: name ?? r.slug, city: { slug: citySlug, nameEn: cityNameEn, nameAr: cityNameAr } })) };
}

