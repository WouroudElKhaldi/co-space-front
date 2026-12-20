import { clientIp, getUser, json, parseQuery, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getSeats } from "@/features/bookings/availability";
import { seatsQuery } from "@/features/bookings/schema";

export const GET = route(async (request, context) => {
  await rateLimit(`availability:${clientIp(request)}`, { windowSeconds: 60, max: 120 });
  const { slug, roomId } = await routeParams(context);
  const query = parseQuery(request, seatsQuery);
  return json(await getSeats({ slug: slug!, roomId: roomId!, ...query, viewer: await getUser(request) }));
});
