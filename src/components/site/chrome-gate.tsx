"use client";

import { usePathname } from "@/i18n/navigation";

/** Pages that stand alone: no menu, no footer, only the logo that leads home. */
const BARE = ["/sign-in", "/sign-up", "/forgot-password", "/reset-password", "/welcome"];

/** Shows the site's header and footer around a page, except on the sign-in pages. */
export function ChromeGate({ header, footer, children }: { header: React.ReactNode; footer: React.ReactNode; children: React.ReactNode }) {
  const path = usePathname();
  // The studio and the admin desk have their own frame; invitations and connecting an AI app look like signing in.
  const bare = BARE.includes(path) || /^\/(studio|admin|invite|oauth)(\/|$)/.test(path);
  return (
    <>
      {!bare && header}
      {children}
      {!bare && footer}
    </>
  );
}
