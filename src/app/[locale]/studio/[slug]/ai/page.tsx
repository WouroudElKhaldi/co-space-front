import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { guard } from "@/components/site/guard";
import { PageHeader } from "@/components/site/dash-parts";
import { KeyManager } from "@/features/assistant/components/key-manager";
import { env } from "@/lib/env";
import "@/styles/pages/account.css";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "assistant" });
  return { title: t("title"), robots: { index: false } };
}

export default async function StudioAiPage({ params }: { params: Promise<{ locale: string; slug: string}> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  await guard(locale, `/studio/${slug}/ai`);
  const t = await getTranslations("assistant");
  return (
    <main id="main" className="p-account wide">
      <PageHeader title={t("title")} lead={t("lead")} back={{ href: `/studio/${slug}`, label: t("back") }} />
      <KeyManager kind="space" api={`/api/v1/studio/spaces/${slug}`} here={`/studio/${slug}/ai`} mcpUrl={new URL("/api/mcp", env.BETTER_AUTH_URL).toString()} />
    </main>
  );
}
