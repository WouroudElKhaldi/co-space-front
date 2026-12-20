import { z } from "zod";
import { json, parseBody, requireUser, route, routeParams } from "@/lib/http";
import { decisionBody } from "@/features/bookings/schema";
import { decideBooking } from "@/features/bookings/service";

export const POST = route(async (request, context) => {
  const user = await requireUser(request);
  const { id } = await routeParams(context);
  const { action } = await parseBody(request, decisionBody);
  return json(await decideBooking({ user, id: z.string().uuid().parse(id), action }));
});
