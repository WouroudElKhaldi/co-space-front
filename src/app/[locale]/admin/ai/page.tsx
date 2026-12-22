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

export default async function AdminAiPage({ params }: { params: Promise<{ locale: string}> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await guard(locale, "/admin/ai", ["admin"]);
  const t = await getTranslations("assistant");
  return (
    <main id="main" className="p-account wide">
      <PageHeader title={t("title")} lead={t("leadAdmin")} />
      <KeyManager kind="admin" api="/api/v1/admin" here="/admin/ai" mcpUrl={new URL("/api/mcp/admin", env.BETTER_AUTH_URL).toString()} />
    </main>
  );
}
