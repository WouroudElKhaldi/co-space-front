import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { guard } from "@/components/site/guard";
import { StudioOverview } from "@/features/studio/components/studio-overview";
import "@/styles/pages/account.css";

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.people" });
  return { title: t("title"), robots: { index: false } };
}

export default async function PersonPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await guard(locale, `/admin/people/${id}`, ["admin"]);
  return (
    <main id="main" className="p-account wide">
      <StudioOverview key={id} person={id} />
    </main>
  );
}
