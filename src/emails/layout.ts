import type { Email } from "@/lib/email";
import { env } from "@/lib/env";
import type { Look } from "./look";

export type Locale = "en" | "ar";
export const localeOf = (locale?: string): Locale => (locale === "ar" ? "ar" : "en");

/** A page of the site in the reader's language, for a button. */
export const pageUrl = (locale: Locale, path = "") => `${env.BETTER_AUTH_URL}/${locale}${path}`;

type Content = {
  locale: Locale;
  title: string;
  /** Names the reader: "Hi Rana,". */
  hello?: string;
  body?: string;
  /** Small label and value rows: where, when, who. */
  facts?: [label: string, value: string][];
  /** Something to show at the desk, in large letters. */
  code?: { label: string; value: string };
  /** Words written by a person, kept with their line breaks. */
  quote?: { label?: string; text: string };
  button?: { label: string; url: string; /** Also print the address, for links that must work even if the button does not. */ show?: boolean };
  note?: string;
};

const words = {
  en: { legal: "Coworking spaces in Lebanon", fallback: "Button not working? Open this link:" },
  ar: { legal: "أماكن العمل المشترك في لبنان", fallback: "الزر لا يعمل؟ افتح هذا الرابط:" },
};

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function toText(c: Content) {
  return [
    c.title,
    c.hello,
    c.body,
    c.facts?.map(([label, value]) => `${label}: ${value}`).join("\n"),
    c.code && `${c.code.label}: ${c.code.value}`,
    c.quote && `${c.quote.label ? `${c.quote.label}:\n` : ""}${c.quote.text}`,
    c.button && `${c.button.label}:\n${c.button.url}`,
    c.note,
  ]
    .filter(Boolean)
    .join("\n\n")
    .concat("\n");
}

// Tables and inline styles only: that is what Gmail and Outlook draw the same way.
function toHtml(c: Content, look: Look) {
  const rtl = c.locale === "ar";
  const start = rtl ? "right" : "left";
  const w = words[c.locale];
  const e = escapeHtml;
  const font = `font-family:${rtl ? "Alexandria,Tahoma" : "Outfit,'Segoe UI'"},Helvetica,Arial,sans-serif`;
  const p = (text: string, style = "") => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:${look.ink};${style}">${e(text).replace(/\n/g, "<br>")}</p>`;
  const small = (text: string) => `<p style="margin:0 0 4px;font-size:13px;line-height:1.5;color:${look.muted}">${e(text)}</p>`;
  const panel = (inner: string) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;background:${look.soft};border-radius:8px"><tr><td align="${start}" style="padding:18px 20px">${inner}</td></tr></table>`;

  const parts = [
    `<h1 style="margin:0 0 16px;font-size:26px;line-height:1.25;font-weight:600;color:${look.ink}">${e(c.title)}</h1>`,
    c.hello && p(c.hello),
    c.body && p(c.body),
    c.facts?.length &&
      panel(
        c.facts
          .map(([label, value], i) => `${small(label)}<p style="margin:0 0 ${i === c.facts!.length - 1 ? 0 : 14}px;font-size:16px;line-height:1.5;font-weight:600;color:${look.ink}"><bdi>${e(value)}</bdi></p>`)
          .join(""),
      ),
    c.code && panel(`${small(c.code.label)}<p dir="ltr" style="margin:0;text-align:${start};font-size:30px;line-height:1.3;font-weight:700;letter-spacing:4px;color:${look.ink}">${e(c.code.value)}</p>`),
    c.quote && panel(`${c.quote.label ? small(c.quote.label) : ""}${p(c.quote.text, "margin:0")}`),
    c.button &&
      `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td bgcolor="${look.hot}" style="border-radius:8px;background:${look.hot}"><a href="${e(c.button.url)}" style="display:inline-block;padding:14px 26px;font-size:16px;line-height:1.2;font-weight:600;color:${look.onHot};text-decoration:none">${e(c.button.label)}</a></td></tr></table>`,
    c.note && p(c.note, `font-size:14px;color:${look.muted}`),
    c.button?.show &&
      `${small(w.fallback)}<p dir="ltr" style="margin:0;text-align:${start};font-size:13px;line-height:1.5;word-break:break-all"><a href="${e(c.button.url)}" style="color:${look.muted}">${e(c.button.url)}</a></p>`,
  ];

  return `<!doctype html>
<html lang="${c.locale}" dir="${rtl ? "rtl" : "ltr"}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${e(c.title)}</title></head>
<body style="margin:0;padding:0;background:${look.bg};${font}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="${rtl ? "rtl" : "ltr"}" style="background:${look.bg};${font}"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${look.line};border-radius:10px;border-collapse:separate;overflow:hidden">
<tr><td align="${start}" bgcolor="${look.deep}" style="padding:26px 32px;background:${look.deep};border-bottom:4px solid ${look.hot}"><a href="${e(pageUrl(c.locale))}" style="color:#ffffff;font-size:22px;font-weight:600;text-decoration:none"><img src="cid:logo" width="130" height="30" alt="CoSpace" style="display:block;border:0;color:#ffffff"></a></td></tr>
<tr><td align="${start}" style="padding:32px 32px 28px;text-align:${start}">${parts.filter(Boolean).join("\n")}</td></tr>
</table>
<p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:${look.muted}"><a href="${e(pageUrl(c.locale))}" style="color:${look.ink};font-weight:600;text-decoration:none">CoSpace</a> &middot; ${w.legal}</p>
</td></tr></table>
</body></html>`;
}

/** Every email goes through here, so they all look the same. The colours are filled in when it is sent. */
export function buildEmail(input: { to: string; subject: string; replyTo?: string } & Content): Email {
  const { to, subject, replyTo, ...content } = input;
  return { to, subject, replyTo, text: toText(content), html: (look) => toHtml(content, look) };
}
