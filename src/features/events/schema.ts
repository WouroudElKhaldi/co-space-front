import { z } from "zod";
import { pageQuery } from "@/lib/http";

export const eventKinds = ["social", "learn", "talk", "quiet"] as const;

export const listEventsQuery = pageQuery.extend({
  spaceSlug: z.string().max(100).optional(),
  city: z.string().max(60).optional(),
  kind: z.enum(eventKinds).optional(),
  locale: z.enum(["en", "ar"]).default("en"),
});

const text = (max: number) => z.string().trim().max(max);

const httpsUrl = z.string().trim().max(500).url().refine((u) => u.startsWith("https://"), "Use an https link");

export const scheduleSchema = z
  .array(z.object({ time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM"), textEn: text(200).min(1), textAr: text(200).min(1) }))
  .max(20);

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
    kind: z.enum(eventKinds).nullish(),
    coverUrl: httpsUrl.nullish(),
    hostName: text(80).min(1).nullish(),
    schedule: scheduleSchema.nullish(),
  })
  .strict();
export type CreateEventBody = z.infer<typeof createEventBody>;

export const updateEventBody = createEventBody.partial().strict();
export type UpdateEventBody = z.infer<typeof updateEventBody>;
