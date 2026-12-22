import { json, requireUser, route, routeParams } from "@/lib/http";
import { cancelInvitation } from "@/features/team/service";

export const DELETE = route(async (request, context) => {
  const user = await requireUser(request);
  const { slug, id } = await routeParams(context);
  return json(await cancelInvitation({ user, slug: slug!, id: id! }));
});
