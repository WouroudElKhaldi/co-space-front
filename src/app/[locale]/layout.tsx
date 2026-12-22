import type { Metadata } from "next";
import { Alexandria, Bricolage_Grotesque, Onest, Outfit } from "next/font/google";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChromeGate } from "@/components/site/chrome-gate";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { Reveal } from "@/components/ui/reveal";
import { TourHost } from "@/features/onboarding/components/tour-host";
import { getSiteSettings } from "@/features/settings/service";
import { env } from "@/lib/env";
import { routing } from "@/i18n/routing";
import "../globals.css";

// Only the two fonts at the top of every page are fetched early; the dashboard's and the Arabic one come when used.
const onest = Onest({ subsets: ["latin"], variable: "--font-onest", display: "swap", adjustFontFallback: false });
const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-display", display: "swap", preload: false, axes: ["opsz"] });
// Outfit has the same round letters as the logo. No fallback metrics, so Arabic goes straight to Alexandria.
const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit", display: "swap", adjustFontFallback: false });
const alexandria = Alexandria({ subsets: ["arabic", "latin"], variable: "--font-alexandria", display: "swap", preload: false });

// Runs before the first paint, so the page never flashes the wrong colours.
const THEME_SCRIPT = `try{var t=localStorage.getItem("cs-theme");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="light"}`;

// Public pages are the same for everyone, so they are kept ready and remade at most once a minute; see lib/refresh.ts
// for changes that show at once. Pages that read who is signed in are still made for each visit.
export const revalidate = 60;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  return {
    metadataBase: new URL(env.BETTER_AUTH_URL),
    title: { default: t("title"), template: "%s · CoSpace" },
    description: t("description"),
    openGraph: { siteName: "CoSpace", type: "website", locale: locale === "ar" ? "ar_LB" : "en_US", title: t("title"), description: t("description") },
    alternates: { languages: Object.fromEntries(routing.locales.map((l) => [l, `/${l}`])) },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("nav");

  const { theme } = await getSiteSettings();
  return (
    <html lang={locale} data-palette={theme} dir={locale === "ar" ? "rtl" : "ltr"} className={`${onest.variable} ${alexandria.variable} ${bricolage.variable} ${outfit.variable}`} suppressHydrationWarning>
      {/* Browser extensions add their own attributes to the body before React starts. */}
      <body suppressHydrationWarning>
        {/* The browser runs it once from the server's page; the copy React builds later is inert. */}
        <script suppressHydrationWarning type={typeof window === "undefined" ? undefined : "application/json"} dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <noscript>
          <style>{".rise{opacity:1;translate:none}"}</style>
        </noscript>
        <NextIntlClientProvider>
          <a className="skip" href="#main">
            {t("skip")}
          </a>
          <ChromeGate header={<SiteHeader />} footer={<SiteFooter />}>
            {children}
          </ChromeGate>
          <TourHost />
          <Reveal />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
