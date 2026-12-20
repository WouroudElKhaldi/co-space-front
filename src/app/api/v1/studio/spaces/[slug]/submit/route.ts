import { json, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { resubmitSpace } from "@/features/listing/service";

export const POST = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`space-edit:${user.id}`, { windowSeconds: 60, max: 30 });
  const { slug } = await routeParams(context);
  return json(await resubmitSpace({ user, slug: slug! }));
});
