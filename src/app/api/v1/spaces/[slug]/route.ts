import { clientIp, getUser, json, parseQuery, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { detailQuery } from "@/features/spaces/schema";
import { getSpaceDetail } from "@/features/spaces/service";

export const GET = route(async (request, context) => {
  await rateLimit(`space:${clientIp(request)}`, { windowSeconds: 60, max: 120 });
  parseQuery(request, detailQuery);
  const { slug } = await routeParams(context);
  return json(await getSpaceDetail(slug!, await getUser(request)));
});
