import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { guard } from "@/components/site/guard";
import { NoticeList } from "@/features/notifications/components/notice-list";
import "@/styles/pages/account.css";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "account.notices" });
  return { title: t("title"), robots: { index: false } };
}

export default async function NotificationsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await guard(locale, "/notifications");
  const t = await getTranslations("account.notices");
  return (
    <main id="main" className="p-account">
      <h1 className="xl">{t("title")}</h1>
      <NoticeList />
    </main>
  );
}
