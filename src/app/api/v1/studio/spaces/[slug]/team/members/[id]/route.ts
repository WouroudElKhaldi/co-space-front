import { json, parseBody, requireUser, route, routeParams } from "@/lib/http";
import { memberBody } from "@/features/team/schema";
import { changeMemberRole, removeMember } from "@/features/team/service";

export const PATCH = route(async (request, context) => {
  const user = await requireUser(request);
  const { slug, id } = await routeParams(context);
  return json(await changeMemberRole({ user, slug: slug!, memberId: id!, roleId: (await parseBody(request, memberBody)).roleId }));
});

export const DELETE = route(async (request, context) => {
  const user = await requireUser(request);
  const { slug, id } = await routeParams(context);
  return json(await removeMember({ user, slug: slug!, memberId: id! }));
});
