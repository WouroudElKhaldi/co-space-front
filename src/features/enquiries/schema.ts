import { z } from "zod";
import { pageQuery } from "@/lib/http";

export const enquiryTopics = ["booking", "listing", "event", "other"] as const;
export const enquiryStatuses = ["new", "answered", "closed"] as const;

const text = (max: number) => z.string().trim().max(max);

export const contactBody = z
  .object({
    name: text(80).min(1),
    email: z.string().trim().toLowerCase().email().max(200),
    topic: z.enum(enquiryTopics),
    message: text(2000).min(5),
    // One optional detail: a booking code, a space name or a number of people.
    extra: text(120).optional(),
    // When it is about one space (for example a monthly rate), the owner gets it.
    spaceSlug: z.string().max(100).optional(),
  })
  .strict();
export type ContactBody = z.infer<typeof contactBody>;

export const listEnquiriesQuery = pageQuery.extend({ status: z.enum(enquiryStatuses).optional() });

export const updateEnquiryBody = z.object({ status: z.enum(enquiryStatuses) }).strict();
