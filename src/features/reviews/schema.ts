import { z } from "zod";
import { pageQuery } from "@/lib/http";

const score = z.number().int().min(1).max(5);

export const createReviewBody = z
  .object({
    rating: score,
    body: z.string().trim().max(1000).default(""),
    // Optional: how it was for the things people look for in a place to work.
    internet: score.nullish(),
    quiet: score.nullish(),
    daylight: score.nullish(),
    coffee: score.nullish(),
  })
  .strict();
export type CreateReviewBody = z.infer<typeof createReviewBody>;

export const updateReviewBody = createReviewBody.partial().strict();
export type UpdateReviewBody = z.infer<typeof updateReviewBody>;

export const listReviewsQuery = pageQuery;
