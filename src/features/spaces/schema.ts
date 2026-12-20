import { z } from "zod";
import { pageQuery } from "@/lib/http";

export const localeSchema = z.enum(["en", "ar"]).default("en");

export const listSpacesQuery = pageQuery.extend({
  city: z.string().max(60).optional(),
  q: z.string().trim().max(80).optional(),
  roomType: z.enum(["open_area", "shared_lounge", "private_lounge", "zoom_pod", "meeting_room", "workshop_room", "event_hall", "solo_room"]).optional(),
  locale: localeSchema,
});
export type ListSpacesQuery = z.infer<typeof listSpacesQuery>;

export const detailQuery = z.object({ locale: localeSchema });

export const availabilityQuery = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  seats: z.coerce.number().int().min(1).max(500).default(1),
  durationMinutes: z.coerce.number().int().min(30).max(24 * 60).optional(),
});
