import type { Email } from "@/lib/email";
import { buildEmail, localeOf } from "./layout";

const words = {
  en: {
    subject: (space: string) => `Join ${space} on CoSpace`,
    body: (by: string, space: string, role: string) => `${by} invited you to work on ${space} as ${role}.`,
    button: "Accept the invitation",
    note: "This link works for 7 days.",
    hello: (name: string) => `Hi ${name},`,
  },
  ar: {
    subject: (space: string) => `انضم إلى ${space} على كوسبيس`,
    body: (by: string, space: string, role: string) => `دعاك ${by} للعمل في ${space} بدور ${role}.`,
    button: "قبول الدعوة",
    note: "الرابط صالح لمدة 7 أيام.",
    hello: (name: string) => `مرحباً ${name}،`,
  },
};

/** Asks someone to work in a space; the link opens /{locale}/invite/{token}. */
export function invitationEmail(input: { to: string; name: string; url: string; locale?: string; spaceName: string; roleName: string; invitedBy: string }): Email {
  const locale = localeOf(input.locale);
  const w = words[locale];
  const subject = w.subject(input.spaceName);
  return buildEmail({ to: input.to, locale, subject, title: subject, hello: w.hello(input.name), body: w.body(input.invitedBy, input.spaceName, input.roleName), button: { label: w.button, url: input.url, show: true }, note: w.note });
}
