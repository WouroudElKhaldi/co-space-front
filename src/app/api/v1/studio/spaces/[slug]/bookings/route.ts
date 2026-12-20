import { json, parseQuery, requireUser, route, routeParams } from "@/lib/http";
import { studioBookingsQuery } from "@/features/studio/schema";
import { listSpaceBookings } from "@/features/studio/service";

export const GET = route(async (request, context) => {
  const user = await requireUser(request);
  const { slug } = await routeParams(context);
  return json(await listSpaceBookings({ user, slug: slug!, query: parseQuery(request, studioBookingsQuery) }));
});
