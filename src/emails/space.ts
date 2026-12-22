import type { Email } from "@/lib/email";
import { buildEmail, localeOf, pageUrl } from "./layout";

type Kind = "approved" | "rejected" | "archived";

const words = {
  en: {
    subjects: { approved: "Your space is live on CoSpace", rejected: "Your space needs changes", archived: "Your space was taken down" },
    bodies: { approved: "People can find it and book it now.", rejected: "Make the changes, then send it to us again.", archived: "People can no longer find it or book it." },
    space: "Space",
    note: "From the CoSpace team",
    button: "Open your studio",
  },
  ar: {
    subjects: { approved: "مساحتك أصبحت متاحة على كوسبيس", rejected: "مساحتك تحتاج إلى تعديلات", archived: "تم إيقاف مساحتك" },
    bodies: { approved: "يمكن للناس الآن العثور عليها وحجزها.", rejected: "أجرِ التعديلات ثم أرسلها إلينا من جديد.", archived: "لم يعد بإمكان الناس العثور عليها أو حجزها." },
    space: "المساحة",
    note: "من فريق كوسبيس",
    button: "افتح لوحة مساحتك",
  },
};

/** Tells the person who listed a space what the team decided. */
export function spaceDecisionEmail(input: { kind: Kind; to: string; locale?: string; spaceName: string; note?: string | null }): Email {
  const locale = localeOf(input.locale);
  const w = words[locale];
  const subject = w.subjects[input.kind];
  return buildEmail({
    to: input.to,
    locale,
    subject,
    title: subject,
    body: w.bodies[input.kind],
    facts: [[w.space, input.spaceName]],
    quote: input.note ? { label: w.note, text: input.note } : undefined,
    button: { label: w.button, url: pageUrl(locale, "/studio") },
  });
}
