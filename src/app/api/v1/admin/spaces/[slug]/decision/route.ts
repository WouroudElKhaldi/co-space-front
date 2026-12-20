import { json, parseBody, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { decideSpace, decisionBody } from "@/features/approvals/service";

export const POST = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`admin:${user.id}`, { windowSeconds: 60, max: 60 });
  const { slug } = await routeParams(context);
  return json(await decideSpace({ user, slug: slug!, body: await parseBody(request, decisionBody) }));
});
