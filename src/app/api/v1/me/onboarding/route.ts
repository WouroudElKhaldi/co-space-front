import { json, parseBody, requireUser, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getOnboarding, patchOnboarding, patchOnboardingBody } from "@/features/onboarding/service";

export const GET = route(async (request) => json(await getOnboarding(await requireUser(request))));

export const PATCH = route(async (request) => {
  const user = await requireUser(request);
  await rateLimit(`onboarding:${user.id}`, { windowSeconds: 60, max: 60 });
  return json(await patchOnboarding({ user, body: await parseBody(request, patchOnboardingBody) }));
});
