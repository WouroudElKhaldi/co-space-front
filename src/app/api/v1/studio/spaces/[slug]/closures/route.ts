import { json, parseBody, parseQuery, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { closuresQuery, createClosureBody } from "@/features/studio/schema";
import { createClosure, listClosures } from "@/features/studio/service";

export const GET = route(async (request, context) => {
  const user = await requireUser(request);
  const { slug } = await routeParams(context);
  return json(await listClosures({ user, slug: slug!, query: parseQuery(request, closuresQuery) }));
});

export const POST = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`closures:${user.id}`, { windowSeconds: 60, max: 30 });
  const { slug } = await routeParams(context);
  const body = await parseBody(request, createClosureBody);
  return json(await createClosure({ user, slug: slug!, body }), 201);
});
