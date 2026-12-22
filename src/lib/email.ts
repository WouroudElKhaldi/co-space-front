import { after } from "next/server";
import { Resend } from "resend";
import { env } from "./env";

export type Email = { to: string; subject: string; html: string; text: string; replyTo?: string };

// Emails sent in this process, newest last. Only filled outside production, for tests and local checks.
export const outbox: Email[] = [];

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

/**
 * Sends an email through Resend. With no API key the email is printed to the console instead,
 * so sign-up and reset links can be followed while developing.
 */
export async function sendEmail(email: Email): Promise<void> {
  if (env.NODE_ENV !== "production") outbox.push(email);
  if (!resend) {
    if (env.NODE_ENV !== "test") console.log(`\n[email] to ${email.to}: ${email.subject}\n${email.text}\n`);
    return;
  }
  const { error } = await resend.emails.send({ from: env.EMAIL_FROM, to: email.to, subject: email.subject, html: email.html, text: email.text, replyTo: email.replyTo });
  if (error) throw new Error(`Could not send email: ${error.message}`);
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
