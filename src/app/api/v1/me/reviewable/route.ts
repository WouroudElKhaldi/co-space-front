import { json, requireUser, route } from "@/lib/http";
import { myReviewable } from "@/features/reviews/service";

export const GET = route(async (request) => json(await myReviewable(await requireUser(request))));
