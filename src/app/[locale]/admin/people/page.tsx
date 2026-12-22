import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/dash-parts";
import { guard } from "@/components/site/guard";
import { People } from "@/features/admin/components/people";
import "@/styles/pages/account.css";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.people" });
  return { title: t("title"), robots: { index: false } };
}

export default async function PeoplePage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  await guard(locale, "/admin/people", ["admin"]);
  const t = await getTranslations("admin.people");
  return (
    <main id="main" className="p-account wide">
      <PageHeader title={t("title")} lead={t("lead")} />
      <People />
    </main>
  );
}
