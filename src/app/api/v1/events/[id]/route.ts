import { z } from "zod";
import { clientIp, getUser, json, parseBody, parseQuery, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { updateEventBody } from "@/features/events/schema";
import { getEvent, updateEvent } from "@/features/events/service";

const id = z.string().uuid();
const localeQuery = z.object({ locale: z.enum(["en", "ar"]).default("en") });

export const GET = route(async (request, context) => {
  await rateLimit(`event:${clientIp(request)}`, { windowSeconds: 60, max: 120 });
  const { locale } = parseQuery(request, localeQuery);
  return json(await getEvent(id.parse((await routeParams(context)).id), await getUser(request), locale));
});

export const PATCH = route(async (request, context) => {
  const user = await requireUser(request);
  const body = await parseBody(request, updateEventBody);
  return json(await updateEvent({ user, eventId: id.parse((await routeParams(context)).id), body }));
});
