import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");

export const hoursSchema = z
  .array(z.object({ weekday: z.number().int().min(0).max(6), opensAt: time, closesAt: time }).refine((h) => h.closesAt > h.opensAt, "Closing must be after opening"))
  .max(28);

const fields = {
  name: text(100).min(2),
  nameAr: text(100).min(2).optional(),
  description: text(2000),
  descriptionAr: text(2000).optional(),
  address: text(200).min(3),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  phone: text(40).nullish(),
  email: z.string().trim().email().max(200).nullish(),
  bookingMode: z.enum(["instant", "approval"]),
  openingHours: hoursSchema.optional(),
};

// Left out when listing: no description, and a request the owner answers.
export const createSpaceBody = z
  .object({ citySlug: z.string().min(1).max(60), ...fields, description: fields.description.default(""), bookingMode: fields.bookingMode.default("approval") })
  .strict();
export type CreateSpaceBody = z.infer<typeof createSpaceBody>;

// Listing in steps: only a name and a city to begin with. The rest is filled in with PATCH, then the draft is submitted.
export const createDraftBody = z.object({ draft: z.literal(true), citySlug: z.string().min(1).max(60), name: fields.name }).strict();
export const createSpaceOrDraftBody = z.union([createDraftBody, createSpaceBody]);

// Changing a space: any of the above (not the city), plus the booking rules.
export const updateSpaceBody = z
  .object({
    ...fields,
    citySlug: z.string().min(1).max(60),
    minBookingMinutes: z.number().int().min(15).max(24 * 60),
    maxBookingMinutes: z.number().int().min(15).max(24 * 60 * 31),
    maxAdvanceDays: z.number().int().min(1).max(365),
    holdMinutes: z.number().int().min(5).max(7 * 24 * 60),
  })
  .partial()
  .strict()
  .refine((b) => b.minBookingMinutes === undefined || b.maxBookingMinutes === undefined || b.maxBookingMinutes >= b.minBookingMinutes, "The longest booking cannot be shorter than the shortest");
export type UpdateSpaceBody = z.infer<typeof updateSpaceBody>;
