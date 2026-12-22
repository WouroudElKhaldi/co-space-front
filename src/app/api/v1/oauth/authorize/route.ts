import { json, parseBody, requireUser, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { authorize, authorizeBody } from "@/features/mcp/oauth";

export const POST = route(async (request) => {
  const user = await requireUser(request);
  await rateLimit(`oauth-authorize:${user.id}`, { windowSeconds: 60, max: 20 });
  return json(await authorize({ user, body: await parseBody(request, authorizeBody) }));
});
