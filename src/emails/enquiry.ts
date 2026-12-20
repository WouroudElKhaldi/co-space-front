import type { Email } from "@/lib/email";

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

type Enquiry = { name: string; email: string; topic: string; message: string; extra: string | null };

/** For the owner or the team: who wrote and what. Reply goes straight to the sender. */
export function enquiryEmail(input: { to: string; spaceName: string | null; enquiry: Enquiry }): Email {
  const { enquiry } = input;
  const subject = input.spaceName ? `New message about ${input.spaceName}` : `New message from ${enquiry.name}`;
  const lines = [`From: ${enquiry.name} <${enquiry.email}>`, `About: ${enquiry.topic}`, ...(enquiry.extra ? [`Detail: ${enquiry.extra}`] : []), "", enquiry.message];
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#1c1917">${lines
    .map((line) => (line ? `<p style="margin:0 0 6px">${escapeHtml(line)}</p>` : "<br>"))
    .join("")}</body></html>`;
  return { to: input.to, subject, html, text: lines.join("\n"), replyTo: enquiry.email };
}
