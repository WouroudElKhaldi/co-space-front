import { z } from "zod";
import { json, requireUser, route, routeParams } from "@/lib/http";
import { getBooking } from "@/features/bookings/service";

export const GET = route(async (request, context) => {
  const user = await requireUser(request);
  const { id } = await routeParams(context);
  return json(await getBooking(user, z.string().uuid().parse(id)));
});
