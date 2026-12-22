import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/dash-parts";
import { guard } from "@/components/site/guard";
import { ThemePicker } from "@/features/admin/components/theme-picker";
import "@/styles/pages/account.css";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.settings" });
  return { title: t("title"), robots: { index: false } };
}

export default async function AdminSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await guard(locale, "/admin/settings", ["admin"]);
  const t = await getTranslations("admin.settings");
  return (
    <main id="main" className="p-account wide">
      <PageHeader title={t("title")} lead={t("lead")} />
      <ThemePicker />
    </main>
  );
}
