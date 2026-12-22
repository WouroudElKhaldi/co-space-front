import { and, asc, count, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import { canManageSpace } from "@/features/spaces/policy";
import { writeAudit } from "@/lib/audit";
import { invalid, notFound } from "@/lib/errors";
import type { SessionUser } from "@/lib/http";

// Photos of a space. They are checked by their own bytes (a renamed file cannot pass), and kept in Postgres until a
// Blob store is set up, then served by GET /api/v1/photos/:id. The first photo of the gallery is the cover.

export const MAX_BYTES = 2_500_000;
const MAX_PHOTOS = 20;

export const photoOrderBody = z.object({ ids: z.array(z.string().uuid()).min(1).max(MAX_PHOTOS) }).strict();

const SIGNATURES: { mimeType: string; matches: (b: Uint8Array) => boolean }[] = [
  { mimeType: "image/jpeg", matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mimeType: "image/png", matches: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { mimeType: "image/webp", matches: (b) => String.fromCharCode(...b.subarray(0, 4)) === "RIFF" && String.fromCharCode(...b.subarray(8, 12)) === "WEBP" },
];

async function mine(user: SessionUser, slug: string) {
  const [space] = await db.select({ id: s.spaces.id, ownerId: s.spaces.ownerId, status: s.spaces.status }).from(s.spaces).where(eq(s.spaces.slug, slug));
  if (!space || !canManageSpace(user, space)) throw notFound("Space not found");
  return space;
}

const gallery = (spaceId: string) => and(eq(s.spaceImages.spaceId, spaceId), isNull(s.spaceImages.roomId));

export async function uploadPhoto(input: { user: SessionUser; slug: string; bytes: Uint8Array }) {
  const space = await mine(input.user, input.slug);
  const { bytes } = input;
  if (bytes.byteLength === 0) throw invalid("The file is empty");
  if (bytes.byteLength > MAX_BYTES) throw invalid("Photos must be smaller than 2.5 MB");
  const kind = SIGNATURES.find((x) => x.matches(bytes));
  if (!kind) throw invalid("Upload a JPEG, PNG or WebP photo");
  return db.transaction(async (tx) => {
    // The space row is locked so two uploads cannot both slip under the limit.
    await tx.select({ id: s.spaces.id }).from(s.spaces).where(eq(s.spaces.id, space.id)).for("update");
    const [{ n }] = (await tx.select({ n: count() }).from(s.spaceImages).where(gallery(space.id))) as [{ n: number }];
    if (n >= MAX_PHOTOS) throw invalid(`A gallery holds up to ${MAX_PHOTOS} photos. Delete one first`);
    const [file] = await tx.insert(s.photoFiles).values({ spaceId: space.id, mimeType: kind.mimeType, bytes: Buffer.from(bytes) }).returning({ id: s.photoFiles.id });
    const url = `/api/v1/photos/${file!.id}`;
    const [image] = await tx.insert(s.spaceImages).values({ spaceId: space.id, url, sortOrder: n }).returning({ id: s.spaceImages.id, url: s.spaceImages.url });
    await writeAudit(tx, { actorId: input.user.id, action: "photo.added", entity: "space", entityId: space.id, data: { photoId: image!.id } });
    return image!;
  });
}

export async function deletePhoto(input: { user: SessionUser; slug: string; photoId: string }) {
  const space = await mine(input.user, input.slug);
  return db.transaction(async (tx) => {
    const [image] = await tx.select({ id: s.spaceImages.id, url: s.spaceImages.url }).from(s.spaceImages).where(and(eq(s.spaceImages.id, input.photoId), gallery(space.id)));
    if (!image) throw notFound("Photo not found");
    await tx.delete(s.spaceImages).where(eq(s.spaceImages.id, image.id));
    const fileId = image.url.startsWith("/api/v1/photos/") ? image.url.slice("/api/v1/photos/".length) : null;
    if (fileId) await tx.delete(s.photoFiles).where(and(eq(s.photoFiles.id, fileId), eq(s.photoFiles.spaceId, space.id)));
    // Close the gap so the order stays 0, 1, 2 ...
    const rest = await tx.select({ id: s.spaceImages.id }).from(s.spaceImages).where(gallery(space.id)).orderBy(asc(s.spaceImages.sortOrder), asc(s.spaceImages.id));
    for (const [i, r] of rest.entries()) await tx.update(s.spaceImages).set({ sortOrder: i }).where(eq(s.spaceImages.id, r.id));
    await writeAudit(tx, { actorId: input.user.id, action: "photo.removed", entity: "space", entityId: space.id, data: { photoId: image.id } });
    return { deleted: true };
  });
}

/** The ids must be exactly the photos of the gallery, in the order wanted. */
export async function orderPhotos(input: { user: SessionUser; slug: string; ids: string[] }) {
  const space = await mine(input.user, input.slug);
  return db.transaction(async (tx) => {
    const rows = await tx.select({ id: s.spaceImages.id }).from(s.spaceImages).where(and(gallery(space.id), inArray(s.spaceImages.id, input.ids)));
    const all = await tx.select({ n: count() }).from(s.spaceImages).where(gallery(space.id));
    if (new Set(input.ids).size !== input.ids.length || rows.length !== input.ids.length || all[0]!.n !== input.ids.length) throw invalid("Send every photo of the space once, in the order you want");
    for (const [i, id] of input.ids.entries()) await tx.update(s.spaceImages).set({ sortOrder: i }).where(eq(s.spaceImages.id, id));
    await writeAudit(tx, { actorId: input.user.id, action: "photo.reordered", entity: "space", entityId: space.id });
    return { ids: input.ids };
  });
}

/** An uploaded photo for anyone: only photos of a space that is approved (or the owner's own, see the route). */
export async function readPhotoFile(id: string) {
  const [row] = await db
    .select({ bytes: s.photoFiles.bytes, mimeType: s.photoFiles.mimeType, status: s.spaces.status, ownerId: s.spaces.ownerId })
    .from(s.photoFiles)
    .innerJoin(s.spaces, eq(s.spaces.id, s.photoFiles.spaceId))
    .where(eq(s.photoFiles.id, id));
  return row ?? null;
}
