import { json, parseBody, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { saveFloorBody } from "@/features/floorplan/schema";
import { getStudioFloors, saveFloor } from "@/features/floorplan/service";

export const GET = route(async (request, context) => {
  const user = await requireUser(request);
  const { slug } = await routeParams(context);
  return json(await getStudioFloors(user, slug!));
});

// Adds a floor with its rooms.
export const POST = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`floorplan:${user.id}`, { windowSeconds: 60, max: 30 });
  const { slug } = await routeParams(context);
  const body = await parseBody(request, saveFloorBody);
  return json(await saveFloor({ user, slug: slug!, floorId: null, body }), 201);
});
