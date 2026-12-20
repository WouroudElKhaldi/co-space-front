import { z } from "zod";
import { json, requireUser, route, routeParams } from "@/lib/http";
import { listAttendees } from "@/features/events/service";

export const GET = route(async (request, context) => {
  const user = await requireUser(request);
  return json(await listAttendees(user, z.string().uuid().parse((await routeParams(context)).id)));
});
