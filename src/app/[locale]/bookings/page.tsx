import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/dash-parts";
import { guard } from "@/components/site/guard";
import { MyBookings } from "@/features/bookings/components/my-bookings";
import "@/styles/pages/account.css";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "account.bookings" });
  return { title: t("title"), robots: { index: false } };
}

export default async function BookingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await guard(locale, "/bookings");
  const t = await getTranslations("account.bookings");
  return (
    <main id="main" className="p-account">
      <PageHeader title={t("title")} lead={t("lead")} />
      <MyBookings />
    </main>
  );
}
