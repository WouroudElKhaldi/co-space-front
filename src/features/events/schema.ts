import { z } from "zod";
import { pageQuery } from "@/lib/http";

export const listEventsQuery = pageQuery.extend({
  spaceSlug: z.string().max(100).optional(),
  locale: z.enum(["en", "ar"]).default("en"),
});

const text = (max: number) => z.string().trim().max(max);

export const createEventBody = z
  .object({
    title: text(120).min(2),
    titleAr: text(120).optional(),
    description: text(2000).default(""),
    descriptionAr: text(2000).optional(),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    capacity: z.number().int().min(1).max(2000),
    roomId: z.string().uuid().optional(),
  })
  .strict();
export type CreateEventBody = z.infer<typeof createEventBody>;

export const updateEventBody = createEventBody.partial().strict();
export type UpdateEventBody = z.infer<typeof updateEventBody>;
