import { json, parseQuery, requireUser, route } from "@/lib/http";
import { overviewQuery, studioOverview } from "@/features/studio/overview";

export const GET = route(async (request) => {
  const user = await requireUser(request);
  return json(await studioOverview({ user, query: parseQuery(request, overviewQuery) }));
});
