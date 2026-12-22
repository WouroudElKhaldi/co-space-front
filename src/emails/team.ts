import type { Email } from "@/lib/email";

type Locale = "en" | "ar";

const escapeHtml = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const words = {
  en: {
    subject: (space: string) => `Join ${space} on CoSpace`,
    body: (by: string, space: string, role: string) => `${by} invited you to work on ${space} as ${role}.`,
    button: "Accept the invitation",
    note: "This link works for 7 days.",
    hello: "Hi",
  },
  ar: {
    subject: (space: string) => `انضم إلى ${space} على كوسبيس`,
    body: (by: string, space: string, role: string) => `دعاك ${by} للعمل في ${space} بدور ${role}.`,
    button: "قبول الدعوة",
    note: "الرابط صالح لمدة 7 أيام.",
    hello: "مرحباً",
  },
};

/** Asks someone to work in a space; the link opens /{locale}/invite/{token}. */
export function invitationEmail(input: { to: string; name: string; url: string; locale?: string; spaceName: string; roleName: string; invitedBy: string }): Email {
  const locale: Locale = input.locale === "ar" ? "ar" : "en";
  const w = words[locale];
  const subject = w.subject(input.spaceName);
  const body = w.body(input.invitedBy, input.spaceName, input.roleName);
  const text = `${w.hello} ${input.name},\n\n${body}\n${w.button}: ${input.url}\n\n${w.note}\n`;
  const html = `<!doctype html><html lang="${locale}" dir="${locale === "ar" ? "rtl" : "ltr"}"><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#1c1917"><p>${escapeHtml(w.hello)} ${escapeHtml(input.name)},</p><p>${escapeHtml(body)}</p><p><a href="${escapeHtml(input.url)}" style="display:inline-block;padding:10px 18px;background:#1c1917;color:#fff;border-radius:8px;text-decoration:none">${escapeHtml(w.button)}</a></p><p style="color:#78716c">${escapeHtml(w.note)}</p></body></html>`;
  return { to: input.to, subject, html, text };
}
