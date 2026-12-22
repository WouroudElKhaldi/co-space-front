import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/dash-parts";
import { guard } from "@/components/site/guard";
import { StudioOverview } from "@/features/studio/components/studio-overview";
import { Icon } from "@/components/ui/icon";
import { Link } from "@/i18n/navigation";
import "@/styles/pages/account.css";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "studio.overview" });
  return { title: t("title"), robots: { index: false } };
}

export default async function StudioPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await guard(locale, "/studio");
  const t = await getTranslations("studio.list");
  const o = await getTranslations("studio.overview");
  return (
    <main id="main" className="p-account">
      <PageHeader
        title={o("title")}
        lead={o("lead")}
        actions={
          <Link className="btn" href="/studio/new" data-tour="studio-new-button">
            <Icon name="plus" />
            {t("add")}
          </Link>
        }
      />
      <StudioOverview />
    </main>
  );
}
