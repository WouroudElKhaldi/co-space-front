import { z } from "zod";
import { json, requireUser, route, routeParams } from "@/lib/http";
import { cancelEvent } from "@/features/events/service";

export const POST = route(async (request, context) => {
  const user = await requireUser(request);
  return json(await cancelEvent({ user, eventId: z.string().uuid().parse((await routeParams(context)).id) }));
});
