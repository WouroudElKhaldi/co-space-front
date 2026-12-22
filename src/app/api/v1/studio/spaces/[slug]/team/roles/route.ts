import { json, parseBody, requireUser, route, routeParams } from "@/lib/http";
import { createRoleBody } from "@/features/team/schema";
import { createRole } from "@/features/team/service";

export const POST = route(async (request, context) => {
  const user = await requireUser(request);
  const { slug } = await routeParams(context);
  return json(await createRole({ user, slug: slug!, body: await parseBody(request, createRoleBody) }), 201);
});
