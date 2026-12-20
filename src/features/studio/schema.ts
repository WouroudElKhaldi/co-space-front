import { z } from "zod";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

// Either one day (`date`) or a range (`from` up to and not including `to`), in the space's time zone.
export const studioBookingsQuery = z
  .object({
    date: date.optional(),
    from: date.optional(),
    to: date.optional(),
    roomId: z.string().uuid().optional(),
    status: z.enum(["held", "confirmed", "declined", "expired", "cancelled"]).optional(),
  })
  .refine((q) => q.date || (q.from && q.to), "Give a date, or from and to");

export const closuresQuery = z.object({ from: date.optional(), to: date.optional() });

export const statsQuery = z.object({ from: date, to: date });

export const createClosureBody = z
  .object({
    // Leave out to close the whole space.
    roomId: z.string().uuid().optional(),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    reason: z.string().trim().max(200).optional(),
  })
  .strict();
export type CreateClosureBody = z.infer<typeof createClosureBody>;
