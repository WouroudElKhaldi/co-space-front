import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/dash-parts";
import { guard } from "@/components/site/guard";
import { NewSpaceForm } from "@/features/studio/components/new-space-form";
import "@/styles/pages/account.css";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "studio.new" });
  return { title: t("title"), robots: { index: false } };
}

export default async function NewSpacePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await guard(locale, "/studio/new");
  const t = await getTranslations("studio.new");
  return (
    <main id="main" className="p-account">
      <PageHeader title={t("title")} lead={t("lead")} />
      <NewSpaceForm />
    </main>
  );
}
