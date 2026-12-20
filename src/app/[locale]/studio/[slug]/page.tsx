import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { guard } from "@/components/site/guard";
import { StudioSpaceLoader } from "@/features/studio/components/studio-space-loader";
import "@/styles/pages/account.css";
import "@/styles/pages/owners.css";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "studio.space" });
  return { title: t("title"), robots: { index: false } };
}

export default async function StudioSpacePage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  await guard(locale, `/studio/${slug}`);
  return (
    <main id="main" className="p-account wide">
      <StudioSpaceLoader slug={slug} />
    </main>
  );
}
