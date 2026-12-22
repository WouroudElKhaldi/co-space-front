import { json, parseBody, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { createKey, createKeyBody, listKeys } from "@/features/mcp/keys";

export const GET = route(async (request, context) => {
  const user = await requireUser(request);
  const { slug } = await routeParams(context);
  return json(await listKeys({ user, slug: slug! }));
});

export const POST = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`keys:${user.id}`, { windowSeconds: 3600, max: 30 });
  const { slug } = await routeParams(context);
  return json(await createKey({ user, slug: slug!, body: await parseBody(request, createKeyBody) }), 201);
});
