import { z } from "zod";
import { json, parseBody, requireUser, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { createReviewBody } from "@/features/reviews/schema";
import { createReview } from "@/features/reviews/service";

export const POST = route(async (request, context) => {
  const user = await requireUser(request);
  await rateLimit(`review:${user.id}`, { windowSeconds: 3600, max: 20 });
  const bookingId = z.string().uuid().parse((await routeParams(context)).id);
  return json(await createReview({ user, bookingId, body: await parseBody(request, createReviewBody) }), 201);
});
