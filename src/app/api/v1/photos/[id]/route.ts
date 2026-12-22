import { z } from "zod";
import { getUser, route, routeParams } from "@/lib/http";
import { notFound } from "@/lib/errors";
import { readPhotoFile } from "@/features/listing/photos";

// Photos of a space nobody may see yet (a draft, a pending space) are for its owner and admins only.
export const GET = route(async (request, context) => {
  const { id } = await routeParams(context);
  if (!z.string().uuid().safeParse(id).success) throw notFound("Photo not found");
  const photo = await readPhotoFile(id!);
  if (!photo) throw notFound("Photo not found");
  const isPublic = photo.status === "approved";
  if (!isPublic) {
    const user = await getUser(request);
    const allowed = user && (user.id === photo.ownerId || (user.role === "admin" && photo.status !== "draft"));
    if (!allowed) throw notFound("Photo not found");
  }
  return new Response(new Uint8Array(photo.bytes), {
    headers: { "content-type": photo.mimeType, "x-content-type-options": "nosniff", "cache-control": isPublic ? "public, max-age=86400, immutable" : "private, no-store" },
  });
});
