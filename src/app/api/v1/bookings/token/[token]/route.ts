import { z } from "zod";
import { json, requireUser, route, routeParams } from "@/lib/http";
import { getBookingByToken } from "@/features/bookings/service";

export const GET = route(async (request, context) => {
  const user = await requireUser(request);
  const { token } = await routeParams(context);
  return json(await getBookingByToken(user, z.string().min(16).max(100).parse(token)));
});
