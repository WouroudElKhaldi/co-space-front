/** Only a path on this site: no other host, no backslash tricks, no control characters. */
export const safePath = (next?: string) => (next && /^\/(?![/\\])[^\u0000-\u001f\\]*$/.test(next) ? next : "/");

type Who = { role?: string | null; hasStudio?: boolean; onboarding?: { show?: boolean } } | null;

/** Where someone lands after signing in: the page they came from, or else the dashboard they work in. */
export function afterSignIn(me: Who, next?: string) {
  if (me?.onboarding?.show) return "/welcome";
  const path = safePath(next);
  if (path !== "/") return path;
  if (me?.role === "admin") return "/admin";
  return me?.role === "owner" || me?.hasStudio ? "/studio" : "/";
}
