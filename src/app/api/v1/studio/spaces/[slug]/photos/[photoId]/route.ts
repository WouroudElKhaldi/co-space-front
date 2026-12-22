import { json, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { deletePhoto } from "@/features/listing/photos";

export const DELETE = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`photo-edit:${user.id}`, { windowSeconds: 60, max: 60 });
  const { slug, photoId } = await routeParams(context);
  return json(await deletePhoto({ user, slug: slug!, photoId: photoId! }));
});
