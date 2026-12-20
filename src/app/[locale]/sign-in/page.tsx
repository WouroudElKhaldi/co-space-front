import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AuthForm } from "@/features/auth/components/auth-form";
import "@/styles/pages/auth.css";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "auth" });
  return { title: t("signIn.title"), robots: { index: false } };
}

export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string; token?: string; error?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { next, token, error } = await searchParams;
  return (
    <main id="main" className="p-auth">
      <div className="card">
        <AuthForm mode="sign-in" next={next} token={token} tokenError={Boolean(error)} google={Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)} />
      </div>
    </main>
  );
}
