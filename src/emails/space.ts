import type { Email } from "@/lib/email";

type Locale = "en" | "ar";
type Kind = "approved" | "rejected" | "archived";

const escapeHtml = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const subjects: Record<Locale, Record<Kind, string>> = {
  en: { approved: "Your space is live on CoSpace", rejected: "Your space needs changes", archived: "Your space was taken down" },
  ar: { approved: "مساحتك أصبحت متاحة على كوسبيس", rejected: "مساحتك تحتاج إلى تعديلات", archived: "تم إيقاف مساحتك" },
};

/** Tells the person who listed a space what the team decided. */
export function spaceDecisionEmail(input: { kind: Kind; to: string; locale?: string; spaceName: string; note?: string | null }): Email {
  const locale: Locale = input.locale === "ar" ? "ar" : "en";
  const subject = subjects[locale][input.kind];
  const lines = [input.spaceName, ...(input.note ? [input.note] : [])];
  const text = `${subject}\n\n${lines.join("\n")}\n`;
  const html = `<!doctype html><html lang="${locale}" dir="${locale === "ar" ? "rtl" : "ltr"}"><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#1c1917"><h2>${escapeHtml(subject)}</h2>${lines
    .map((l) => `<p>${escapeHtml(l)}</p>`)
    .join("")}</body></html>`;
  return { to: input.to, subject, html, text };
}
