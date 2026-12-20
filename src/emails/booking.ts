import type { Email } from "@/lib/email";

type Locale = "en" | "ar";
type Kind = "confirmed" | "requested" | "declined" | "cancelled" | "new_request";

const escapeHtml = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const subjects: Record<Locale, Record<Kind, string>> = {
  en: {
    confirmed: "Your booking is confirmed",
    requested: "We sent your request to the space",
    declined: "Your booking request was declined",
    cancelled: "A booking was cancelled",
    new_request: "New booking request",
  },
  ar: {
    confirmed: "تم تأكيد حجزك",
    requested: "أرسلنا طلبك إلى المساحة",
    declined: "تم رفض طلب الحجز",
    cancelled: "تم إلغاء حجز",
    new_request: "طلب حجز جديد",
  },
};

export function bookingEmail(input: { kind: Kind; to: string; locale?: string; spaceName: string; roomName: string; when: string; checkInCode?: string }): Email {
  const locale: Locale = input.locale === "ar" ? "ar" : "en";
  const subject = subjects[locale][input.kind];
  const lines = [`${input.spaceName} - ${input.roomName}`, input.when];
  if (input.kind === "confirmed" && input.checkInCode) lines.push(`${locale === "ar" ? "رمز الدخول" : "Check-in code"}: ${input.checkInCode}`);
  const text = `${subject}\n\n${lines.join("\n")}\n`;
  const html = `<!doctype html><html lang="${locale}" dir="${locale === "ar" ? "rtl" : "ltr"}"><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#1c1917"><h2>${escapeHtml(subject)}</h2>${lines
    .map((l) => `<p>${escapeHtml(l)}</p>`)
    .join("")}</body></html>`;
  return { to: input.to, subject, html, text };
}
