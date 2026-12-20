import { json, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { saveSpace, unsaveSpace } from "@/features/saved/service";

export const PUT = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`save:${user.id}`, { windowSeconds: 60, max: 60 });
  return json(await saveSpace(user, (await routeParams(context)).slug!));
});

export const DELETE = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`save:${user.id}`, { windowSeconds: 60, max: 60 });
  return json(await unsaveSpace(user, (await routeParams(context)).slug!));
});
