import { json, requireUser, route, routeParams } from "@/lib/http";
import { getTeam } from "@/features/team/service";

export const GET = route(async (request, context) => {
  const user = await requireUser(request);
  const { slug } = await routeParams(context);
  return json(await getTeam({ user, slug: slug! }));
});
