import type { Email } from "@/lib/email";
import { buildEmail, localeOf } from "./layout";

const words = {
  en: {
    verifySubject: "Confirm your email for CoSpace",
    verifyTitle: "Welcome to CoSpace",
    verifyBody: "Confirm your email to start booking.",
    verifyButton: "Confirm email",
    resetSubject: "Reset your CoSpace password",
    resetTitle: "Choose a new password",
    resetBody: "We got a request to reset your password.",
    resetButton: "Choose a new password",
    resetNote: "This link works for one hour. If it was not you, ignore this email.",
    hello: (name: string) => `Hi ${name},`,
  },
  ar: {
    verifySubject: "أكّد بريدك الإلكتروني في كوسبيس",
    verifyTitle: "أهلاً بك في كوسبيس",
    verifyBody: "أكّد بريدك الإلكتروني لتبدأ الحجز.",
    verifyButton: "تأكيد البريد",
    resetSubject: "إعادة تعيين كلمة المرور في كوسبيس",
    resetTitle: "اختر كلمة مرور جديدة",
    resetBody: "وصلنا طلب لإعادة تعيين كلمة المرور.",
    resetButton: "اختر كلمة مرور جديدة",
    resetNote: "الرابط صالح لمدة ساعة. إن لم تكن أنت، تجاهل هذه الرسالة.",
    hello: (name: string) => `مرحباً ${name}،`,
  },
};

type Input = { to: string; name: string; url: string; locale?: string };

export function verifyEmail(input: Input): Email {
  const locale = localeOf(input.locale);
  const w = words[locale];
  return buildEmail({ to: input.to, locale, subject: w.verifySubject, title: w.verifyTitle, hello: w.hello(input.name), body: w.verifyBody, button: { label: w.verifyButton, url: input.url, show: true } });
}

export function resetPasswordEmail(input: Input): Email {
  const locale = localeOf(input.locale);
  const w = words[locale];
  return buildEmail({ to: input.to, locale, subject: w.resetSubject, title: w.resetTitle, hello: w.hello(input.name), body: w.resetBody, button: { label: w.resetButton, url: input.url, show: true }, note: w.resetNote });
}
