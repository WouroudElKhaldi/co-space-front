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
    // The exact seats wanted (a desk picked on the floor plan). As many as `seats`; leave out to let the server choose.
    resourceIds: z.array(z.string().uuid()).min(1).max(500).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (!value.resourceIds) return;
    if (value.resourceIds.length !== value.seats) ctx.addIssue({ code: "custom", path: ["resourceIds"], message: "Give exactly as many seat ids as seats" });
    else if (new Set(value.resourceIds).size !== value.resourceIds.length) ctx.addIssue({ code: "custom", path: ["resourceIds"], message: "Each seat can only be listed once" });
  });
export type CreateBookingBody = z.infer<typeof createBookingBody>;

export const idempotencyKey = z.string().min(8).max(100).regex(/^[A-Za-z0-9_-]+$/);

export const decisionBody = z.object({ action: z.enum(["confirm", "decline"]) }).strict();

export const listBookingsQuery = pageQuery;
export const ownerListQuery = pageQuery.extend({ status: z.enum(["held", "confirmed", "declined", "expired", "cancelled"]).optional() });

export const seatsQuery = z.object({ startsAt: z.coerce.date(), endsAt: z.coerce.date() });
