import { z } from "zod";
import { json, requireUser, route, routeParams } from "@/lib/http";
import { removeClosure } from "@/features/studio/service";

export const DELETE = route(async (request, context) => {
  const user = await requireUser(request);
  const params = await routeParams(context);
  return json(await removeClosure({ user, slug: params.slug!, groupId: z.string().uuid().parse(params.groupId) }));
});
