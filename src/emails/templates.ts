import type { Email } from "@/lib/email";

type Locale = "en" | "ar";

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const words = {
  en: {
    verifySubject: "Confirm your email for CoSpace",
    verifyBody: "Welcome to CoSpace. Confirm your email to start booking.",
    verifyButton: "Confirm email",
    resetSubject: "Reset your CoSpace password",
    resetBody: "We got a request to reset your password. This link works for one hour. If it was not you, ignore this email.",
    resetButton: "Choose a new password",
    hello: "Hi",
  },
  ar: {
    verifySubject: "أكّد بريدك الإلكتروني في كوسبيس",
    verifyBody: "أهلاً بك في كوسبيس. أكّد بريدك الإلكتروني لتبدأ الحجز.",
    verifyButton: "تأكيد البريد",
    resetSubject: "إعادة تعيين كلمة المرور في كوسبيس",
    resetBody: "وصلنا طلب لإعادة تعيين كلمة المرور. الرابط صالح لمدة ساعة. إن لم تكن أنت، تجاهل هذه الرسالة.",
    resetButton: "اختر كلمة مرور جديدة",
    hello: "مرحباً",
  },
} as const;

function layout(locale: Locale, name: string, body: string, button: string, url: string) {
  const w = words[locale];
  const dir = locale === "ar" ? "rtl" : "ltr";
  const safeUrl = escapeHtml(url);
  const html = `<!doctype html><html lang="${locale}" dir="${dir}"><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#1c1917">
<p>${w.hello} ${escapeHtml(name)},</p>
<p>${body}</p>
<p><a href="${safeUrl}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#1c1917;color:#fff;text-decoration:none">${button}</a></p>
<p style="color:#78716c;font-size:13px">${safeUrl}</p>
</body></html>`;
  const text = `${w.hello} ${name},\n\n${body}\n\n${url}\n`;
  return { html, text };
}

export function verifyEmail(input: { to: string; name: string; url: string; locale?: string }): Email {
  const locale: Locale = input.locale === "ar" ? "ar" : "en";
  const w = words[locale];
  return { to: input.to, subject: w.verifySubject, ...layout(locale, input.name, w.verifyBody, w.verifyButton, input.url) };
}

export function resetPasswordEmail(input: { to: string; name: string; url: string; locale?: string }): Email {
  const locale: Locale = input.locale === "ar" ? "ar" : "en";
  const w = words[locale];
  return { to: input.to, subject: w.resetSubject, ...layout(locale, input.name, w.resetBody, w.resetButton, input.url) };
}
