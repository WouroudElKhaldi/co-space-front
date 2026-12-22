import { json, parseBody, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { orderPhotos, photoOrderBody } from "@/features/listing/photos";

export const PUT = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`photo-edit:${user.id}`, { windowSeconds: 60, max: 60 });
  const { slug } = await routeParams(context);
  const body = await parseBody(request, photoOrderBody);
  return json(await orderPhotos({ user, slug: slug!, ids: body.ids }));
});
