import { json, parseBody, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { updateSpaceBody } from "@/features/listing/schema";
import { updateSpace } from "@/features/listing/service";

export const PATCH = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`space-edit:${user.id}`, { windowSeconds: 60, max: 30 });
  const { slug } = await routeParams(context);
  return json(await updateSpace({ user, slug: slug!, body: await parseBody(request, updateSpaceBody) }));
});
