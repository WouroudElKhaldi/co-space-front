import { json, parseQuery, requireUser, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { describeRequest, requestQuery } from "@/features/mcp/oauth";

export const GET = route(async (request) => {
  const user = await requireUser(request);
  await rateLimit(`oauth-request:${user.id}`, { windowSeconds: 60, max: 30 });
  return json(await describeRequest({ user, query: parseQuery(request, requestQuery) }));
});
