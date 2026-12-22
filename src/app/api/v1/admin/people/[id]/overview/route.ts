import { json, parseQuery, requireUser, route, routeParams } from "@/lib/http";
import { personOverview } from "@/features/admin/people";
import { overviewQuery } from "@/features/studio/overview";

export const GET = route(async (request, context) => {
  const user = await requireUser(request);
  const { id } = await routeParams(context);
  return json(await personOverview({ user, id: id!, query: parseQuery(request, overviewQuery) }));
});
