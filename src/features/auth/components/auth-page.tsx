import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { Wordmark } from "@/components/site/wordmark";
import { Link, redirect } from "@/i18n/navigation";
import { getMe } from "@/features/account/service";
import { auth } from "@/lib/auth";
import { afterSignIn } from "../after-sign-in";
import { AuthAside, type Slide } from "./auth-aside";
import { AuthForm, type AuthMode } from "./auth-form";
import { listSpacesQuery } from "@/features/spaces/schema";
import { listSpaces } from "@/features/spaces/service";

type Query = { next?: string; token?: string; error?: string };

/** Every sign-in page. */
export async function AuthPage({ mode, query }: { mode: AuthMode; query: Query }) {
  const locale = await getLocale();
  // Already signed in (or just back from Google): straight on to where this person works.
  if (mode === "sign-in" || mode === "sign-up") {
    const session = await auth.api.getSession({ headers: await headers() });
    if (session) redirect({ href: afterSignIn(await getMe(session.user as Parameters<typeof getMe>[0]), query.next), locale });
  }
  return (
    <AuthFrame>
      <AuthForm mode={mode} next={query.next} token={query.token} tokenError={Boolean(query.error)} google={Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)} />
    </AuthFrame>
  );
}

/** The frame of the sign-in, invitation and connect pages: what to fill in on one side, real spaces on the other. */
export async function AuthFrame({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const found = await listSpaces(listSpacesQuery.parse({ limit: 12, locale })).catch(() => null);
  const slides: Slide[] = (found?.items ?? [])
    .filter((s) => s.photos[0])
    .slice(0, 4)
    .map((s) => ({ slug: s.slug, name: s.name, cityEn: s.city.nameEn, cityAr: s.city.nameAr ?? s.city.nameEn, fromCents: s.fromPriceCents, currency: s.currency, url: s.photos[0]!.url }));
  return (
    <main id="main" className="p-auth">
      <div className="side">
        <Link className="logo" href="/" aria-label="CoSpace"><Wordmark /></Link>
        <div className="card">{children}</div>
      </div>
      <AuthAside slides={slides} />
    </main>
  );
}
