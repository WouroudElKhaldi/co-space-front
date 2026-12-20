import { hashPassword } from "better-auth/crypto";
import { Pool } from "pg";
import type { Page } from "@playwright/test";

export const PASSWORD = "correct-horse-battery";
const pool = () => new Pool({ connectionString: process.env.DATABASE_URL });

/** A fresh verified owner who has not seen the welcome yet. */
export async function makeOwner() {
  const id = `e2e-${Date.now()}`;
  const email = `${id}@cospace.test`;
  const db = pool();
  await db.query(`insert into "user" (id, name, email, email_verified, role) values ($1, 'Test Owner', $2, true, 'owner')`, [id, email]);
  await db.query(`insert into account (id, user_id, account_id, provider_id, password) values ($1, $2, $2, 'credential', $3)`, [`acc-${id}`, id, await hashPassword(PASSWORD)]);
  await db.end();
  return { id, email };
}

export async function removeUser(id: string) {
  const db = pool();
  await db.query(`delete from "user" where id = $1`, [id]);
  await db.end();
}

export async function signIn(page: Page, email: string) {
  await page.goto("/en/sign-in");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("textbox", { name: "Password" }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  // The sign-in is done when the page has left the sign-in form (the cookie is set by then).
  await page.waitForURL((url) => !/sign-in/.test(url.pathname));
}
