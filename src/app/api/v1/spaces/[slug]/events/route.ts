import { json, parseBody, requireUser, route, routeParams } from "@/lib/http";
import { createEventBody } from "@/features/events/schema";
import { createEvent } from "@/features/events/service";

export const POST = route(async (request, context) => {
  const user = await requireUser(request);
  const { slug } = await routeParams(context);
  const body = await parseBody(request, createEventBody);
  return json(await createEvent({ user, spaceSlug: slug!, body }), 201);
});
