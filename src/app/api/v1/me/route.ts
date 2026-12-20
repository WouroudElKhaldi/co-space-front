import { json, parseBody, requireUser, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { deleteMe, deleteMeBody, getMe, updateMe, updateMeBody } from "@/features/account/service";

export const GET = route(async (request) => json(await getMe(await requireUser(request))));

export const PATCH = route(async (request) => {
  const user = await requireUser(request);
  await rateLimit(`me:${user.id}`, { windowSeconds: 60, max: 20 });
  return json(await updateMe(user, await parseBody(request, updateMeBody)));
});

// Deleting needs the password again; a few wrong tries an hour are enough.
export const DELETE = route(async (request) => {
  const user = await requireUser(request);
  await rateLimit(`me-delete:${user.id}`, { windowSeconds: 3600, max: 5 });
  return json(await deleteMe({ user, ...(await parseBody(request, deleteMeBody)) }));
});
