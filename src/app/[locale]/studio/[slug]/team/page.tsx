import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { guard } from "@/components/site/guard";
import { TeamPage } from "@/features/team/components/team-page";
import "@/styles/pages/account.css";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "team" });
  return { title: t("title"), robots: { index: false } };
}

export default async function StudioTeamPage({ params }: { params: Promise<{ locale: string; slug: string}> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  await guard(locale, `/studio/${slug}/team`);
  return (
    <main id="main" className="p-account wide">
      <TeamPage slug={slug} />
    </main>
  );
}
