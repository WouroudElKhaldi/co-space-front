import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { redirect } from "@/i18n/navigation";

type Role = "member" | "owner" | "admin";

/**
 * Runs on the server before a private page is drawn, so nobody sees the page shell flash before being sent away.
 * Signed out: to sign in, then back here. Wrong role: home. The API checks again on every call.
 */
export async function guard(locale: string, next: string, roles?: Role[]) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return redirect({ href: `/sign-in?next=${encodeURIComponent(next)}`, locale });
  const role = ((session.user as { role?: Role }).role ?? "member") as Role;
  if (roles && !roles.includes(role)) return redirect({ href: "/", locale });
}
