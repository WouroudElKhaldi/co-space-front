import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/dash-parts";
import { guard } from "@/components/site/guard";
import { AdminDesk } from "@/features/admin/components/admin-desk";
import "@/styles/pages/account.css";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin" });
  return { title: t("title"), robots: { index: false } };
}

export default async function AdminPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await guard(locale, "/admin", ["admin"]);
  const t = await getTranslations("admin");
  return (
    <main id="main" className="p-account wide">
      <PageHeader title={t("title")} lead={t("lead")} />
      <AdminDesk />
    </main>
  );
}
