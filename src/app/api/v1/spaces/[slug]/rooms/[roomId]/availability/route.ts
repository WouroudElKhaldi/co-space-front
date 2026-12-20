import { clientIp, getUser, json, parseQuery, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getAvailability } from "@/features/bookings/availability";
import { availabilityQuery } from "@/features/spaces/schema";

export const GET = route(async (request, context) => {
  await rateLimit(`availability:${clientIp(request)}`, { windowSeconds: 60, max: 120 });
  const { slug, roomId } = await routeParams(context);
  const query = parseQuery(request, availabilityQuery);
  return json(await getAvailability({ slug: slug!, roomId: roomId!, query, viewer: await getUser(request) }));
});
