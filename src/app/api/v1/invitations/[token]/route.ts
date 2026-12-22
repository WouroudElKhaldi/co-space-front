import { clientIp, json, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getInvitation } from "@/features/team/service";

export const GET = route(async (request, context) => {
  await rateLimit(`invitation:${clientIp(request)}`, { windowSeconds: 60, max: 30 });
  const { token } = await routeParams(context);
  return json(await getInvitation({ token: token! }));
});
