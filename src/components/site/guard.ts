import { headers } from "next/headers";
import { cache } from "react";
import { auth } from "@/lib/auth";
import { type Mode, modeOf } from "@/features/account/mode";
import { redirect } from "@/i18n/navigation";

type Role = "member" | "owner" | "admin";

/** The signed-in person's role, or null when signed out. Asked once per request, however many parts of the page need it. */
export const currentRole = cache(async (): Promise<Role | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  return session ? (((session.user as { role?: Role }).role ?? "member") as Role) : null;
});

/** Whether the signed-in person is booking or hosting; booking when signed out. */
export const currentMode = cache(async (): Promise<Mode> => {
  const session = await auth.api.getSession({ headers: await headers() });
  return session ? (await modeOf(session.user.id)).mode : "booking";
});

/**
 * Runs on the server before a private page is drawn, so nobody sees the page shell flash before being sent away.
 * Signed out: to sign in, then back here. Wrong role: home. The API checks again on every call.
 */
export async function guard(locale: string, next: string, roles?: Role[]) {
  const role = await currentRole();
  if (!role) return redirect({ href: `/sign-in?next=${encodeURIComponent(next)}`, locale });
  if (roles && !roles.includes(role)) return redirect({ href: "/", locale });
}
