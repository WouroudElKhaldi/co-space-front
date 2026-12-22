import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ConnectApp, type AppRequest } from "@/features/assistant/components/connect-app";
import { AuthFrame } from "@/features/auth/components/auth-page";
import "@/styles/pages/auth.css";

type Query = Record<string, string | string[] | undefined>;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "connect" });
  return { title: t("meta"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/** Only a complete request with a proper proof (PKCE, S256) is worth asking anyone about. */
function readRequest(q: Query): AppRequest | null {
  const one = (k: string) => (typeof q[k] === "string" ? q[k] : undefined);
  const clientId = one("client_id");
  const redirectUri = one("redirect_uri");
  const codeChallenge = one("code_challenge");
  if (!clientId || !redirectUri || !URL.canParse(redirectUri) || !codeChallenge) return null;
  if (one("response_type") !== "code" || one("code_challenge_method") !== "S256") return null;
  return { clientId, redirectUri, codeChallenge, state: one("state"), resource: one("resource") };
}

export default async function ConnectPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Query> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const here = `/oauth/workspace?${new URLSearchParams(Object.entries(query).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])))}`;
  return (
    <AuthFrame>
      <ConnectApp request={readRequest(query)} here={here} />
    </AuthFrame>
  );
}
