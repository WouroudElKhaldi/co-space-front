import { json, requireUser, route, routeParams } from "@/lib/http";
import { personSpaces } from "@/features/admin/people";

export const GET = route(async (request, context) => {
  const user = await requireUser(request);
  const { id } = await routeParams(context);
  return json(await personSpaces({ user, id: id! }));
});
