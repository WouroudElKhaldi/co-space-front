import { after } from "next/server";
import nodemailer from "nodemailer";
import { Resend } from "resend";
import { LOGOS } from "@/emails/logo";
import { LOOKS, type Look } from "@/emails/look";
import { getSiteSettings } from "@/features/settings/service";
import { env } from "./env";

/** The html takes the colours last, so an email always wears the theme the site has when it leaves. */
export type Email = { to: string; subject: string; html: (look: Look) => string; text: string; replyTo?: string };

// Emails sent in this process, newest last. Only filled outside production, for tests and local checks.
export const outbox: Email[] = [];

const address = env.EMAIL_FROM.match(/<(.+)>/)?.[1] ?? env.EMAIL_FROM;
const from = env.EMAIL_FROM.includes("<") ? env.EMAIL_FROM : `CoSpace <${address}>`;

const gmail = env.GMAIL_APP_PASSWORD
  ? nodemailer.createTransport({ service: "gmail", auth: { user: address, pass: env.GMAIL_APP_PASSWORD }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 })
  : null;
const resend = !gmail && env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

/**
 * Sends an email through Gmail or Resend, whichever is set up. With neither it is printed to the console instead,
 * so sign-up and reset links can be followed while developing. Tests and the sample `.test` accounts never get real mail.
 */
export async function sendEmail(email: Email): Promise<void> {
  if (env.NODE_ENV !== "production") outbox.push(email);
  if (env.NODE_ENV === "test") return;
  if ((!gmail && !resend) || email.to.endsWith(".test")) {
    console.log(`\n[email] to ${email.to}: ${email.subject}\n${email.text}\n`);
    return;
  }
  const { theme } = await getSiteSettings();
  const message = { from, to: email.to, subject: email.subject, html: email.html(LOOKS[theme]), text: email.text, replyTo: email.replyTo };
  const logo = { filename: "logo.png", content: Buffer.from(LOGOS[theme], "base64"), contentType: "image/png" };
  if (gmail) {
    await gmail.sendMail({ ...message, attachments: [{ ...logo, cid: "logo", contentDisposition: "inline" }] });
  } else if (resend) {
    const { error } = await resend.emails.send({ ...message, attachments: [{ ...logo, contentId: "logo" }] });
    if (error) throw new Error(`Could not send email: ${error.message}`);
  }
}

/**
 * Starts a send without making the caller wait, and logs a failure instead of throwing. On Vercel the server may be
 * paused as soon as the answer is out, so `after` keeps it awake until the email has left.
 */
export function sendEmailInBackground(email: Email): void {
  const sending = sendEmail(email).catch((error) => console.error("[email] failed", error));
  try {
    after(sending);
  } catch {
    // Not inside a request (a test or a script): nothing to keep awake.
  }
}
