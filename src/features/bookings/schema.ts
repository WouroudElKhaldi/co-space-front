import { z } from "zod";
import { pageQuery } from "@/lib/http";

export const createBookingBody = z
  .object({
    spaceSlug: z.string().min(1).max(100),
    roomId: z.string().uuid(),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    seats: z.number().int().min(1).max(500).default(1),
    // Monthly and yearly stays are an enquiry to the owner, not a booking.
    unit: z.enum(["hour", "day"]).default("hour"),
    note: z.string().trim().max(500).optional(),
  })
  .strict();
export type CreateBookingBody = z.infer<typeof createBookingBody>;

export const idempotencyKey = z.string().min(8).max(100).regex(/^[A-Za-z0-9_-]+$/);

export const decisionBody = z.object({ action: z.enum(["confirm", "decline"]) }).strict();

export const listBookingsQuery = pageQuery;
export const ownerListQuery = pageQuery.extend({ status: z.enum(["held", "confirmed", "declined", "expired", "cancelled"]).optional() });
