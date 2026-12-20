import { clientIp, getUser, json, parseQuery, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { listEventsQuery } from "@/features/events/schema";
import { listEvents } from "@/features/events/service";

export const GET = route(async (request) => {
  await rateLimit(`events:${clientIp(request)}`, { windowSeconds: 60, max: 120 });
  return json(await listEvents(parseQuery(request, listEventsQuery), new Date(), await getUser(request)));
});
