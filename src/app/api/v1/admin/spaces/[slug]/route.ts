import { json, requireUser, route, routeParams } from "@/lib/http";
import { spaceOwner } from "@/features/admin/people";

export const GET = route(async (request, context) => {
  const user = await requireUser(request);
  const { slug } = await routeParams(context);
  return json(await spaceOwner({ user, slug: slug! }));
});
