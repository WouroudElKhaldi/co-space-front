import { clientIp, getUser, json, parseQuery, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { photosQuery } from "@/features/spaces/schema";
import { listPhotos } from "@/features/spaces/service";

export const GET = route(async (request, context) => {
  await rateLimit(`photos:${clientIp(request)}`, { windowSeconds: 60, max: 120 });
  const { slug } = await routeParams(context);
  return json(await listPhotos(slug!, await getUser(request), parseQuery(request, photosQuery)));
});
