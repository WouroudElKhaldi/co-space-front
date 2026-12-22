import { randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, isNull, ne } from "drizzle-orm";
import { accessSpace, isPermission, PERMISSIONS } from "@/features/team/permissions";
import { db } from "@/db/client";
import { isUniqueViolation } from "@/db/errors";
import * as s from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { conflict, invalid, notFound } from "@/lib/errors";
import type { SessionUser } from "@/lib/http";
import type { CreateSpaceBody, UpdateSpaceBody } from "./schema";
import type { z } from "zod";
import type { createDraftBody, createSpaceOrDraftBody } from "./schema";

const MAX_WAITING = 5;
const MAX_DRAFTS = 10;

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

export async function createSpaceOrDraft(input: { user: SessionUser; body: z.infer<typeof createSpaceOrDraftBody> }) {
  if ("draft" in input.body) return createDraft({ user: input.user, body: input.body });
  return createSpace({ user: input.user, body: input.body });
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

const UNSET = { address: "", lat: 0, lng: 0 };

/** The first step of listing: a name and a city. Nobody else sees a draft, and it does not wait for an admin. */
async function createDraft(input: { user: SessionUser; body: z.infer<typeof createDraftBody> }) {
  const { user, body } = input;
  const [city] = await db.select({ id: s.cities.id }).from(s.cities).where(eq(s.cities.slug, body.citySlug));
  if (!city) throw invalid("Unknown city", { field: "citySlug" });
  const [drafts] = await db.select({ n: count() }).from(s.spaces).where(and(eq(s.spaces.ownerId, user.id), eq(s.spaces.status, "draft")));
  if (drafts!.n >= MAX_DRAFTS) throw conflict(`You already have ${MAX_DRAFTS} drafts. Finish or delete one first`);
  const base = slugify(body.name) || "space";
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = attempt === 0 ? base : `${base}-${randomBytes(2).toString("hex")}`;
    try {
      return await db.transaction(async (tx) => {
        const [space] = await tx.insert(s.spaces).values({ ownerId: user.id, cityId: city.id, slug, status: "draft", ...UNSET }).returning({ id: s.spaces.id, slug: s.spaces.slug, status: s.spaces.status });
        await upsertTranslation(tx, space!.id, "en", { name: body.name, description: "" });
        await writeAudit(tx, { actorId: user.id, action: "space.draft_created", entity: "space", entityId: space!.id });
        return { slug: space!.slug, status: space!.status };
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw conflict("Could not find a free address for that name, try another name");
}

async function mine(user: SessionUser, slug: string) {
  // Without the permission, a space looks exactly like one that does not exist.
  const space = await accessSpace(user, slug, "space.manage");
  if (!space) throw notFound("Space not found");
  return space;
}

export async function updateSpace(input: { user: SessionUser; slug: string; body: UpdateSpaceBody }) {
  const space = await mine(input.user, input.slug);
  const { name, nameAr, description, descriptionAr, openingHours, citySlug, ...columns } = input.body;
  let cityId: string | undefined;
  if (citySlug) {
    const [city] = await db.select({ id: s.cities.id }).from(s.cities).where(eq(s.cities.slug, citySlug));
    if (!city) throw invalid("Unknown city", { field: "citySlug" });
    cityId = city.id;
  }
  await db.transaction(async (tx) => {
    if (Object.keys(columns).length || cityId) {
      await tx.update(s.spaces).set({ ...columns, ...(cityId ? { cityId } : {}), updatedAt: new Date() }).where(eq(s.spaces.id, space.id));
    }
    await upsertTranslation(tx, space.id, "en", { name, description });
    await upsertTranslation(tx, space.id, "ar", { name: nameAr, description: descriptionAr });
    if (openingHours) await replaceHours(tx, space.id, openingHours);
    await writeAudit(tx, { actorId: input.user.id, action: "space.updated", entity: "space", entityId: space.id, data: { fields: Object.keys(input.body) } });
  });
  return { slug: input.slug, status: space.status };
}

export const STEP_KEYS = ["where", "describe", "photos", "rooms", "hours", "booking", "contact"] as const;

/** One of my spaces as the listing editor needs it, with which steps are done. */
export async function getStudioSpace(input: { user: SessionUser; slug: string }) {
  const space = await mine(input.user, input.slug);
  const [row] = await db
    .select({ status: s.spaces.status, address: s.spaces.address, lat: s.spaces.lat, lng: s.spaces.lng, phone: s.spaces.phone, email: s.spaces.email, bookingMode: s.spaces.bookingMode, citySlug: s.cities.slug })
    .from(s.spaces)
    .innerJoin(s.cities, eq(s.cities.id, s.spaces.cityId))
    .where(eq(s.spaces.id, space.id));
  const translations = await db.select().from(s.spaceTranslations).where(eq(s.spaceTranslations.spaceId, space.id));
  const en = translations.find((t) => t.locale === "en");
  const ar = translations.find((t) => t.locale === "ar");
  const hours = await db.select({ weekday: s.openingHours.weekday, opensAt: s.openingHours.opensAt, closesAt: s.openingHours.closesAt }).from(s.openingHours).where(eq(s.openingHours.spaceId, space.id)).orderBy(asc(s.openingHours.weekday), asc(s.openingHours.opensAt));
  const photos = await db.select({ id: s.spaceImages.id, url: s.spaceImages.url }).from(s.spaceImages).where(and(eq(s.spaceImages.spaceId, space.id), isNull(s.spaceImages.roomId))).orderBy(asc(s.spaceImages.sortOrder), asc(s.spaceImages.id));
  const [rooms] = await db.select({ n: count() }).from(s.rooms).innerJoin(s.floors, eq(s.floors.id, s.rooms.floorId)).where(and(eq(s.floors.spaceId, space.id), eq(s.rooms.active, true)));
  const placed = row!.address !== "";
  const done: Record<(typeof STEP_KEYS)[number], boolean> = {
    where: placed,
    describe: (en?.name ?? "").length >= 2 && (en?.description ?? "").length > 0,
    photos: photos.length > 0,
    rooms: rooms!.n > 0,
    hours: hours.length > 0,
    booking: true,
    contact: Boolean(row!.phone || row!.email),
  };
  const steps = STEP_KEYS.map((key) => ({ key, done: done[key] }));
  return {
    slug: input.slug,
    status: row!.status,
    name: en?.name ?? input.slug,
    nameAr: ar?.name ?? "",
    description: en?.description ?? "",
    descriptionAr: ar?.description ?? "",
    citySlug: row!.citySlug,
    address: placed ? row!.address : null,
    lat: placed ? row!.lat : null,
    lng: placed ? row!.lng : null,
    phone: row!.phone,
    email: row!.email,
    bookingMode: row!.bookingMode,
    openingHours: hours,
    photos,
    roomCount: rooms!.n,
    steps,
    ready: steps.every((x) => x.done),
  };
}

/** Sends a draft to the admins once every step is done, or a turned-down space back to the queue. */
export async function resubmitSpace(input: { user: SessionUser; slug: string }) {
  const space = await mine(input.user, input.slug);
  if (space.status !== "rejected" && space.status !== "draft") throw conflict("Only a draft or a space that was turned down can be sent");
  if (space.status === "draft") {
    const detail = await getStudioSpace(input);
    if (!detail.ready) throw conflict("Some steps are not done yet", { missing: detail.steps.filter((x) => !x.done).map((x) => x.key) });
    const [waiting] = await db.select({ n: count() }).from(s.spaces).where(and(eq(s.spaces.ownerId, input.user.id), eq(s.spaces.status, "pending")));
    if (waiting!.n >= MAX_WAITING) throw conflict(`You already have ${MAX_WAITING} spaces waiting for approval`);
  }
  const from = space.status;
  await db.transaction(async (tx) => {
    await tx.update(s.spaces).set({ status: "pending", reviewNote: null, updatedAt: new Date() }).where(and(eq(s.spaces.id, space.id), eq(s.spaces.status, from)));
    await writeAudit(tx, { actorId: input.user.id, action: from === "draft" ? "space.submitted" : "space.resubmitted", entity: "space", entityId: space.id });
  });
  return { slug: input.slug, status: "pending" as const };
}

/** Only a draft can be deleted: a listed space has history. */
export async function deleteDraft(input: { user: SessionUser; slug: string }) {
  const space = await mine(input.user, input.slug);
  if (space.status !== "draft") throw conflict("Only a draft can be deleted");
  await db.transaction(async (tx) => {
    await tx.delete(s.spaces).where(and(eq(s.spaces.id, space.id), eq(s.spaces.status, "draft")));
    await writeAudit(tx, { actorId: input.user.id, action: "space.draft_deleted", entity: "space", entityId: space.id });
  });
  return { deleted: true };
}

/** The spaces I listed, whatever their status, and the ones I work in with what I may do there. */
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
  const own = rows.map(({ citySlug, cityNameEn, cityNameAr, name, ...r }) => ({ ...r, name: name ?? r.slug, city: { slug: citySlug, nameEn: cityNameEn, nameAr: cityNameAr }, access: { isOwner: true, permissions: [...PERMISSIONS] as string[] } }));
  const worked = await db
    .select({ slug: s.spaces.slug, status: s.spaces.status, reviewNote: s.spaces.reviewNote, createdAt: s.spaces.createdAt, citySlug: s.cities.slug, cityNameEn: s.cities.nameEn, cityNameAr: s.cities.nameAr, name: s.spaceTranslations.name, permissions: s.spaceRoles.permissions })
    .from(s.spaceMembers)
    .innerJoin(s.spaces, eq(s.spaces.id, s.spaceMembers.spaceId))
    .innerJoin(s.spaceRoles, eq(s.spaceRoles.id, s.spaceMembers.roleId))
    .innerJoin(s.cities, eq(s.cities.id, s.spaces.cityId))
    .leftJoin(s.spaceTranslations, and(eq(s.spaceTranslations.spaceId, s.spaces.id), eq(s.spaceTranslations.locale, "en")))
    .where(and(eq(s.spaceMembers.userId, user.id), ne(s.spaces.status, "draft")))
    .orderBy(desc(s.spaces.createdAt));
  const team = worked.map(({ citySlug, cityNameEn, cityNameAr, name, permissions, ...r }) => ({ ...r, name: name ?? r.slug, city: { slug: citySlug, nameEn: cityNameEn, nameAr: cityNameAr }, access: { isOwner: false, permissions: permissions.filter(isPermission) as string[] } }));
  return { items: [...own, ...team] };
}

