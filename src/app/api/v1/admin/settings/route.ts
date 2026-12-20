import { json, parseBody, requireUser, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { updateSettingsBody } from "@/features/settings/schema";
import { setTheme } from "@/features/settings/service";

export const PATCH = route(async (request) => {
  const user = await requireUser(request);
  await rateLimit(`settings:${user.id}`, { windowSeconds: 60, max: 20 });
  const body = await parseBody(request, updateSettingsBody);
  return json(await setTheme({ user, theme: body.theme }));
});
