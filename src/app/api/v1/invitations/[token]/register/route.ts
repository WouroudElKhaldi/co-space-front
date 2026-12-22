import { clientIp, json, parseBody, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { registerBody } from "@/features/team/schema";
import { registerFromInvitation } from "@/features/team/service";

export const POST = route(async (request, context) => {
  await rateLimit(`invitation-register:${clientIp(request)}`, { windowSeconds: 3600, max: 10 });
  const { token } = await routeParams(context);
  return json(await registerFromInvitation({ token: token!, body: await parseBody(request, registerBody) }), 201);
});
