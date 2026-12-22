import { json, requireUser, route, routeParams } from "@/lib/http";
import { deleteKey } from "@/features/mcp/keys";

export const DELETE = route(async (request, context) => {
  const user = await requireUser(request);
  const { id } = await routeParams(context);
  return json(await deleteKey({ user, slug: null, id: id! }));
});
