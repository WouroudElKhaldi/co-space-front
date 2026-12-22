import { json, requireUser, route, routeParams } from "@/lib/http";
import { invalid } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { MAX_BYTES, uploadPhoto } from "@/features/listing/photos";

export const POST = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`photo-upload:${user.id}`, { windowSeconds: 60, max: 30 });
  const { slug } = await routeParams(context);
  // Refuse a huge body before reading it.
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES + 100_000) throw invalid("Photos must be smaller than 2.5 MB");
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw invalid("Send the photo in a form field called file");
  return json(await uploadPhoto({ user, slug: slug!, bytes: new Uint8Array(await file.arrayBuffer()) }), 201);
});
