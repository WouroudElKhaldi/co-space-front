import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { guard } from "@/components/site/guard";
import { StudioOverview } from "@/features/studio/components/studio-overview";
import { MySpaces } from "@/features/studio/components/my-spaces";
import "@/styles/pages/account.css";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "studio.list" });
  return { title: t("title"), robots: { index: false } };
}

export default async function StudioPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await guard(locale, "/studio");
  const t = await getTranslations("studio.list");
  return (
    <main id="main" className="p-account">
      <h1 className="xl">{t("title")}</h1>
      <p className="lead">{t("lead")}</p>
      <StudioOverview />
      <MySpaces />
    </main>
  );
}
