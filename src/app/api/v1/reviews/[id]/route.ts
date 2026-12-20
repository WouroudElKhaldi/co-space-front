import { z } from "zod";
import { json, parseBody, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { updateReviewBody } from "@/features/reviews/schema";
import { deleteReview, updateReview } from "@/features/reviews/service";

const idOf = async (context: Parameters<typeof routeParams>[0]) => z.string().uuid().parse((await routeParams(context)).id);

export const PATCH = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`review:${user.id}`, { windowSeconds: 3600, max: 40 });
  return json(await updateReview({ user, id: await idOf(context), body: await parseBody(request, updateReviewBody) }));
});

export const DELETE = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`review:${user.id}`, { windowSeconds: 3600, max: 40 });
  return json(await deleteReview({ user, id: await idOf(context) }));
});
