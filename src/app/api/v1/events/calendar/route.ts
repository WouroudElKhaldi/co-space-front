import { clientIp, json, parseQuery, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { calendarQuery } from "@/features/events/schema";
import { eventCalendar } from "@/features/events/service";

export const GET = route(async (request) => {
  await rateLimit(`events:${clientIp(request)}`, { windowSeconds: 60, max: 120 });
  return json(await eventCalendar(parseQuery(request, calendarQuery)));
});
