import { json, parseQuery, requireUser, route, routeParams } from "@/lib/http";
import { statsQuery } from "@/features/studio/schema";
import { occupancyStats } from "@/features/studio/service";

export const GET = route(async (request, context) => {
  const user = await requireUser(request);
  const { slug } = await routeParams(context);
  return json(await occupancyStats({ user, slug: slug!, query: parseQuery(request, statsQuery) }));
});
