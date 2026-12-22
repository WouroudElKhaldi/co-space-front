import { json, requireUser, route, routeParams } from "@/lib/http";
import { disconnectApp } from "@/features/mcp/keys";

export const DELETE = route(async (request, context) => {
  const user = await requireUser(request);
  const { slug, id } = await routeParams(context);
  return json(await disconnectApp({ user, slug: slug!, id: id! }));
});
