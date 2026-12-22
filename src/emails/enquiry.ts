import type { Email } from "@/lib/email";
import { buildEmail } from "./layout";

type Enquiry = { name: string; email: string; topic: string; message: string; extra: string | null };

/** For the owner or the team: who wrote and what. Reply goes straight to the sender. */
export function enquiryEmail(input: { to: string; spaceName: string | null; enquiry: Enquiry }): Email {
  const { enquiry } = input;
  const subject = input.spaceName ? `New message about ${input.spaceName}` : `New message from ${enquiry.name}`;
  return buildEmail({
    to: input.to,
    replyTo: enquiry.email,
    locale: "en",
    subject,
    title: subject,
    facts: [["From", `${enquiry.name} <${enquiry.email}>`], ["About", enquiry.topic], ...(enquiry.extra ? [["Detail", enquiry.extra] as [string, string]] : [])],
    quote: { label: "Message", text: enquiry.message },
    note: `Reply to this email to answer ${enquiry.name}.`,
  });
}
