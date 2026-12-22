import { json, parseBody, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { updateSpaceBody } from "@/features/listing/schema";
import { deleteDraft, getStudioSpace, updateSpace } from "@/features/listing/service";

export const GET = route(async (request, context) => {
  const user = await requireUser(request);
  const { slug } = await routeParams(context);
  return json(await getStudioSpace({ user, slug: slug! }));
});

export const DELETE = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`space-edit:${user.id}`, { windowSeconds: 60, max: 30 });
  const { slug } = await routeParams(context);
  return json(await deleteDraft({ user, slug: slug! }));
});

export const PATCH = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`space-edit:${user.id}`, { windowSeconds: 60, max: 30 });
  const { slug } = await routeParams(context);
  return json(await updateSpace({ user, slug: slug!, body: await parseBody(request, updateSpaceBody) }));
});
