import type { Email } from "@/lib/email";
import { buildEmail, localeOf, pageUrl } from "./layout";

type Kind = "confirmed" | "requested" | "declined" | "cancelled" | "new_request";

const words = {
  en: {
    subjects: {
      confirmed: "Your booking is confirmed",
      requested: "We sent your request to the space",
      declined: "Your booking request was declined",
      cancelled: "A booking was cancelled",
      new_request: "New booking request",
    },
    bodies: {
      confirmed: "Your place is saved. Show the code below when you arrive.",
      requested: "We will email you as soon as they answer.",
      declined: "The space could not take this one. Another time or another space may still be free.",
      cancelled: "The place is free again.",
      new_request: "Someone would like to book with you. Accept or decline it in your studio.",
    },
    space: "Space",
    room: "Room",
    when: "When",
    code: "Check-in code",
    mine: "See your bookings",
    studio: "Open your studio",
  },
  ar: {
    subjects: {
      confirmed: "تم تأكيد حجزك",
      requested: "أرسلنا طلبك إلى المساحة",
      declined: "تم رفض طلب الحجز",
      cancelled: "تم إلغاء حجز",
      new_request: "طلب حجز جديد",
    },
    bodies: {
      confirmed: "مكانك محجوز. أظهر الرمز أدناه عند وصولك.",
      requested: "سنراسلك فور وصول الرد.",
      declined: "لم تتمكن المساحة من قبول هذا الطلب. قد تجد وقتاً آخر أو مساحة أخرى متاحة.",
      cancelled: "أصبح المكان متاحاً من جديد.",
      new_request: "هناك من يرغب بالحجز لديك. اقبل الطلب أو ارفضه من لوحة مساحتك.",
    },
    space: "المساحة",
    room: "الغرفة",
    when: "الموعد",
    code: "رمز الدخول",
    mine: "شاهد حجوزاتك",
    studio: "افتح لوحة مساحتك",
  },
};

/** `forSpace` is for the people who run the space; without it the email is for the person who booked. */
export function bookingEmail(input: { kind: Kind; to: string; locale?: string; forSpace?: boolean; spaceName: string; roomName: string; when: string; checkInCode?: string }): Email {
  const locale = localeOf(input.locale);
  const w = words[locale];
  const subject = w.subjects[input.kind];
  return buildEmail({
    to: input.to,
    locale,
    subject,
    title: subject,
    body: w.bodies[input.kind],
    facts: [[w.space, input.spaceName], [w.room, input.roomName], [w.when, input.when]],
    code: input.kind === "confirmed" && input.checkInCode ? { label: w.code, value: input.checkInCode } : undefined,
    button: input.forSpace ? { label: w.studio, url: pageUrl(locale, "/studio") } : { label: w.mine, url: pageUrl(locale, "/bookings") },
  });
}
