import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/dash-parts";
import { currentMode, guard } from "@/components/site/guard";
import { ModeSwitch } from "@/features/account/components/mode-switch";
import { StartListing } from "@/features/studio/components/start-listing";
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
  const m = await getTranslations("mode");
  const hosting = (await currentMode()) === "hosting";
  return (
    <main id="main" className="p-account">
      <PageHeader title={t("title")} lead={t("lead")} />
      {hosting ? (
        <StartListing />
      ) : (
        <section className="panel tohost">
          <h2>{m("listTitle")}</h2>
          <p>{m("listText")}</p>
          <ModeSwitch to="hosting" className="btn" stay />
        </section>
      )}
    </main>
  );
}
