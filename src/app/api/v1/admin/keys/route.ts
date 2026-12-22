import { json, parseBody, requireUser, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { createKey, createKeyBody, listKeys } from "@/features/mcp/keys";

export const GET = route(async (request) => json(await listKeys({ user: await requireUser(request), slug: null })));

export const POST = route(async (request) => {
  const user = await requireUser(request);
  await rateLimit(`keys:${user.id}`, { windowSeconds: 3600, max: 30 });
  return json(await createKey({ user, slug: null, body: await parseBody(request, createKeyBody) }), 201);
});
