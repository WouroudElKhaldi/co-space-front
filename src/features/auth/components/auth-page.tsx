import { getLocale } from "next-intl/server";
import { Wordmark } from "@/components/site/wordmark";
import { Link } from "@/i18n/navigation";
import { AuthAside, type Slide } from "./auth-aside";
import { AuthForm, type AuthMode } from "./auth-form";
import { listSpacesQuery } from "@/features/spaces/schema";
import { listSpaces } from "@/features/spaces/service";

type Query = { next?: string; token?: string; error?: string };

/** Every sign-in page: the form on one side and a few real spaces on the other. */
export async function AuthPage({ mode, query }: { mode: AuthMode; query: Query }) {
  const found = await listSpaces(listSpacesQuery.parse({ limit: 12, locale: await getLocale() })).catch(() => null);
  const slides: Slide[] = (found?.items ?? [])
    .filter((s) => s.photos[0])
    .slice(0, 4)
    .map((s) => ({ slug: s.slug, name: s.name, cityEn: s.city.nameEn, cityAr: s.city.nameAr ?? s.city.nameEn, fromCents: s.fromPriceCents, currency: s.currency, url: s.photos[0]!.url }));
  return (
    <main id="main" className="p-auth">
      <div className="side">
        <Link className="logo" href="/" aria-label="CoSpace"><Wordmark /></Link>
        <div className="card">
          <AuthForm mode={mode} next={query.next} token={query.token} tokenError={Boolean(query.error)} google={Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)} />
        </div>
      </div>
      <AuthAside slides={slides} />
    </main>
  );
}
