import { json, parseBody, requireUser, route, routeParams } from "@/lib/http";
import { updateRoleBody } from "@/features/team/schema";
import { deleteRole, updateRole } from "@/features/team/service";

export const PATCH = route(async (request, context) => {
  const user = await requireUser(request);
  const { slug, id } = await routeParams(context);
  return json(await updateRole({ user, slug: slug!, roleId: id!, body: await parseBody(request, updateRoleBody) }));
});

export const DELETE = route(async (request, context) => {
  const user = await requireUser(request);
  const { slug, id } = await routeParams(context);
  return json(await deleteRole({ user, slug: slug!, roleId: id! }));
});
