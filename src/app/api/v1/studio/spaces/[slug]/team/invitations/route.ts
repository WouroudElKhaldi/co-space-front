import { json, parseBody, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { inviteBody } from "@/features/team/schema";
import { inviteMember } from "@/features/team/service";

export const POST = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`team-invite:${user.id}`, { windowSeconds: 3600, max: 30 });
  const { slug } = await routeParams(context);
  return json(await inviteMember({ user, slug: slug!, body: await parseBody(request, inviteBody), locale: user.locale }), 201);
});
