import { clientIp, json, parseQuery, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { listSpacesQuery } from "@/features/spaces/schema";
import { listSpaces } from "@/features/spaces/service";

export const GET = route(async (request) => {
  await rateLimit(`spaces:${clientIp(request)}`, { windowSeconds: 60, max: 120 });
  return json(await listSpaces(parseQuery(request, listSpacesQuery)));
});
