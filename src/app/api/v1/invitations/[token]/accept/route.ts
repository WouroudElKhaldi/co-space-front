import { clientIp, json, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { acceptInvitation } from "@/features/team/service";

export const POST = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`invitation:${clientIp(request)}`, { windowSeconds: 60, max: 30 });
  const { token } = await routeParams(context);
  return json(await acceptInvitation({ user, token: token! }));
});
