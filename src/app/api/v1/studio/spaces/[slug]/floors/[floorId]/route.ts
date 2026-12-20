import { z } from "zod";
import { json, parseBody, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { saveFloorBody } from "@/features/floorplan/schema";
import { deleteFloor, saveFloor } from "@/features/floorplan/service";

const floorId = z.string().uuid();

// Saves the whole floor in one go. The body carries the version the editor loaded.
export const PUT = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`floorplan:${user.id}`, { windowSeconds: 60, max: 30 });
  const params = await routeParams(context);
  const body = await parseBody(request, saveFloorBody);
  return json(await saveFloor({ user, slug: params.slug!, floorId: floorId.parse(params.floorId), body }));
});

export const DELETE = route(async (request, context) => {
  const user = await requireUser(request);
  const params = await routeParams(context);
  return json(await deleteFloor({ user, slug: params.slug!, floorId: floorId.parse(params.floorId) }));
});
