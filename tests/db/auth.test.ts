import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { createAuth } from "@/lib/auth";
import { LOOKS } from "@/emails/look";
import { outbox } from "@/lib/email";
import { resetPasswordEmail } from "@/emails/templates";

// Runs against a real Postgres. Users made here use @auth-test.local and are deleted afterwards.
const auth = createAuth({ rateLimit: false });
const client = new Client({ connectionString: process.env.DATABASE_URL });
const base = "http://localhost:3000/api/auth";
const password = "a-long-enough-password";

const post = (auth_: typeof auth, path: string, body: unknown, ip = "10.0.0.1") =>
  auth_.handler(
    new Request(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3000", "x-forwarded-for": ip },
      body: JSON.stringify(body),
    }),
  );

const linkInLastEmail = () => outbox.at(-1)!.text.split("\n").find((line) => line.startsWith("http"))!;

const signUp = (email: string, extra: Record<string, unknown> = {}) => post(auth, "/sign-up/email", { name: "Test", email, password, ...extra });

beforeEach(async () => {
  outbox.length = 0;
  if (!(client as unknown as { _connected?: boolean })._connected) await client.connect();
  await client.query(`delete from "user" where email like '%@auth-test.local'`);
});
afterAll(async () => {
  await client.query(`delete from "user" where email like '%@auth-test.local'`);
  await client.end();
});

describe("sign-up", () => {
  it("never lets the request choose a role", async () => {
    await signUp("sneaky@auth-test.local", { role: "admin" });
    const { rows } = await client.query(`select role from "user" where email = 'sneaky@auth-test.local'`);
    // Either the request was refused or the user is a plain member. An admin must never come out of it.
    expect(rows.every((row) => row.role === "member")).toBe(true);
  });

  it("starts as a member and sends a verification email", async () => {
    const response = await signUp("new@auth-test.local");
    expect(response.status).toBe(200);
    const { rows } = await client.query(`select role, email_verified from "user" where email = 'new@auth-test.local'`);
    expect(rows[0]).toMatchObject({ role: "member", email_verified: false });
    expect(outbox.at(-1)?.to).toBe("new@auth-test.local");
  });

  it("refuses a short password", async () => {
    const response = await post(auth, "/sign-up/email", { name: "T", email: "short@auth-test.local", password: "short" });
    expect(response.status).toBe(400);
  });

  it("does not store the password as plain text", async () => {
    await signUp("hash@auth-test.local");
    const { rows } = await client.query(`select password from account where user_id = (select id from "user" where email = 'hash@auth-test.local')`);
    expect(rows[0].password).not.toContain(password);
  });
});

describe("verification and sign-in", () => {
  it("blocks sign-in until the email is confirmed, then allows it", async () => {
    await signUp("verify@auth-test.local");
    const blocked = await post(auth, "/sign-in/email", { email: "verify@auth-test.local", password });
    expect(blocked.status).toBe(403);

    const verified = await auth.handler(new Request(linkInLastEmail(), { headers: { "x-forwarded-for": "10.0.0.1" } }));
    expect([200, 302]).toContain(verified.status);

    const ok = await post(auth, "/sign-in/email", { email: "verify@auth-test.local", password });
    expect(ok.status).toBe(200);
  });
});

describe("password reset", () => {
  it("sends a one-time link that sets a new password", async () => {
    await signUp("reset@auth-test.local");
    await client.query(`update "user" set email_verified = true where email = 'reset@auth-test.local'`);
    outbox.length = 0;

    const requested = await post(auth, "/request-password-reset", { email: "reset@auth-test.local", redirectTo: "http://localhost:3000/reset" });
    expect(requested.status).toBe(200);
    const token = outbox.at(-1)!.text.match(/reset-password\/([^?\s]+)/)![1];

    const done = await post(auth, "/reset-password", { token, newPassword: "another-long-password" });
    expect(done.status).toBe(200);
    const again = await post(auth, "/reset-password", { token, newPassword: "yet-another-password" });
    expect(again.status).not.toBe(200);

    expect((await post(auth, "/sign-in/email", { email: "reset@auth-test.local", password })).status).not.toBe(200);
    expect((await post(auth, "/sign-in/email", { email: "reset@auth-test.local", password: "another-long-password" })).status).toBe(200);
  });

  it("gives the same answer for an unknown email", async () => {
    const response = await post(auth, "/request-password-reset", { email: "nobody@auth-test.local", redirectTo: "http://localhost:3000/reset" });
    expect(response.status).toBe(200);
    expect(outbox).toHaveLength(0);
  });
});

describe("rate limits", () => {
  it("slows down repeated sign-in attempts from one address", async () => {
    // The counters live in the database, so clear the ones this test uses.
    await client.query(`delete from rate_limit where key like '10.9.9.9%'`);
    const limited = createAuth({ rateLimit: true });
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      statuses.push((await post(limited, "/sign-in/email", { email: "who@auth-test.local", password: "wrong-password-1" }, "10.9.9.9")).status);
    }
    expect(statuses.at(-1)).toBe(429);
    expect(statuses.slice(0, 5)).not.toContain(429);
  });
});

describe("emails", () => {
  it("escapes a name that contains HTML", () => {
    const email = resetPasswordEmail({ to: "a@b.c", name: `<script>alert(1)</script>`, url: "http://x/y" });
    expect(email.html(LOOKS.ember)).not.toContain("<script>");
    expect(email.html(LOOKS.ember)).toContain("&lt;script&gt;");
  });

  it("writes Arabic emails for Arabic users", () => {
    const email = resetPasswordEmail({ to: "a@b.c", name: "Omar", url: "http://x/y", locale: "ar" });
    expect(email.html(LOOKS.ember)).toContain('dir="rtl"');
  });
});
