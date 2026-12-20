import { json, parseBody, requireUser, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { tourAction, tourBody } from "@/features/onboarding/service";

export const POST = route(async (request) => {
  const user = await requireUser(request);
  await rateLimit(`onboarding:${user.id}`, { windowSeconds: 60, max: 60 });
  return json(await tourAction({ user, body: await parseBody(request, tourBody) }));
});
