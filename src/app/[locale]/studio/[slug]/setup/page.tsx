import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { guard } from "@/components/site/guard";
import { ListingSteps } from "@/features/studio/components/listing-steps";
import { LISTING_STEPS } from "@/features/studio/listing";
import "@/styles/pages/account.css";
import "@/styles/pages/owners.css";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "studio.new" });
  return { title: t("title"), robots: { index: false } };
}

export default async function SetupPage({ params, searchParams }: { params: Promise<{ locale: string; slug: string }>; searchParams: Promise<{ step?: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  await guard(locale, `/studio/${slug}/setup`);
  const { step } = await searchParams;
  return (
    <main id="main" className="p-account wide">
      <ListingSteps slug={slug} step={LISTING_STEPS.find((s) => s === step) ?? "where"} />
    </main>
  );
}
