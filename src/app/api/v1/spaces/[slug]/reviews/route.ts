import { clientIp, getUser, json, parseQuery, route, routeParams } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { listReviewsQuery } from "@/features/reviews/schema";
import { listSpaceReviews } from "@/features/reviews/service";

export const GET = route(async (request, context) => {
  await rateLimit(`reviews:${clientIp(request)}`, { windowSeconds: 60, max: 120 });
  const { slug } = await routeParams(context);
  return json(await listSpaceReviews({ slug: slug!, viewer: await getUser(request), query: parseQuery(request, listReviewsQuery) }));
});
