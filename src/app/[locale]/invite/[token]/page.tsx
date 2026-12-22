import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AuthFrame } from "@/features/auth/components/auth-page";
import { Invite } from "@/features/team/components/invite";
import "@/styles/pages/auth.css";

// The address holds a private code, so no copy of this page is kept.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "invite" });
  return { title: t("meta"), robots: { index: false, follow: false } };
}

export default async function InvitePage({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  return (
    <AuthFrame>
      <Invite token={token} />
    </AuthFrame>
  );
}
