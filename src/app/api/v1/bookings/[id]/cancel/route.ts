import { z } from "zod";
import { json, requireUser, route, routeParams } from "@/lib/http";
import { cancelBooking } from "@/features/bookings/service";

export const POST = route(async (request, context) => {
  const user = await requireUser(request);
  const { id } = await routeParams(context);
  return json(await cancelBooking({ user, id: z.string().uuid().parse(id) }));
});
