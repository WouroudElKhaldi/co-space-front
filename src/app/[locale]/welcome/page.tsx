import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { guard } from "@/components/site/guard";
import { Welcome } from "@/features/onboarding/components/welcome";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "welcome" });
  return { title: t("title"), robots: { index: false } };
}

export default async function WelcomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await guard(locale, "/welcome");
  return <Welcome />;
}
