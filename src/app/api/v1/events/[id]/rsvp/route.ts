import { z } from "zod";
import { json, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { cancelRsvp, rsvp } from "@/features/events/service";

const id = z.string().uuid();

export const POST = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`rsvp:${user.id}`, { windowSeconds: 60, max: 30 });
  return json(await rsvp({ user, eventId: id.parse((await routeParams(context)).id) }));
});

export const DELETE = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`rsvp:${user.id}`, { windowSeconds: 60, max: 30 });
  return json(await cancelRsvp({ user, eventId: id.parse((await routeParams(context)).id) }));
});
