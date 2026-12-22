"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { signIn, signOut, useSession } from "@/lib/auth-client";
import { send } from "@/components/send";

type Invite = { status: "pending" | "accepted" | "expired" | "cancelled"; spaceName: string; slug: string; roleName: string; invitedByName: string; email: string; name: string; hasAccount: boolean };

/**
 * Where an invitation email leads. Someone new makes an account here, someone with one signs in and accepts; either
 * way they join with the role the owner chose.
 */
export function Invite({ token }: { token: string }) {
  const t = useTranslations("invite");
  const ta = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();
  const { data: session, isPending } = useSession();
  const [invite, setInvite] = useState<Invite | "missing" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const api = `/api/v1/invitations/${encodeURIComponent(token)}`;

  const load = useCallback(async () => {
    const res = await send<Invite>(`/api/v1/invitations/${encodeURIComponent(token)}`);
    setInvite(res.ok ? res.body : "missing");
  }, [token]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the answer arrives later, not during the effect
    void load();
  }, [load]);

  if (!invite || isPending) return <p className="lead">{t("loading")}</p>;
  if (invite === "missing" || invite.status === "cancelled") return <Notice title={t("badTitle")} text={t("bad")} />;
  if (invite.status === "expired") return <Notice title={t("expiredTitle")} text={t("expired", { name: invite.invitedByName })} />;
  const studio = `/studio/${invite.slug}`;
  if (invite.status === "accepted")
    return (
      <Notice title={t("doneTitle")} text={t("done", { place: invite.spaceName })}>
        <Link className="btn" href={studio}>{t("open")}</Link>
      </Notice>
    );

  const join = async (work: () => Promise<string | null>) => {
    setBusy(true);
    setError("");
    const problem = await work();
    if (problem === null) return router.push(studio);
    setError(problem);
    setBusy(false);
  };
  const accept = () =>
    join(async () => {
      const res = await send(`${api}/accept`, "POST", {});
      return res.ok ? null : (res.message ?? t("failed"));
    });
  const register = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get("password"));
    void join(async () => {
      const res = await send(`${api}/register`, "POST", { name: String(f.get("name")).trim(), password });
      if (!res.ok) return res.message ?? t("failed");
      const { error: e2 } = await signIn.email({ email: invite.email, password });
      if (e2) router.push(`/sign-in?next=${encodeURIComponent(studio)}`);
      return e2 ? "" : null;
    });
  };
  const mine = session?.user.email.toLowerCase() === invite.email.toLowerCase();

  return (
    <div className="msg">
      <h1>{t("title", { place: invite.spaceName })}</h1>
      <p>{t.rich("lead", { name: invite.invitedByName, role: invite.roleName, b: (x) => <b>{x}</b> })}</p>
      {session && mine && <button className="btn" disabled={busy} onClick={() => void accept()}>{t("join")}</button>}
      {session && !mine && (
        <>
          <p>{t("other", { email: invite.email, current: session.user.email })}</p>
          <button className="btn soft" onClick={() => void signOut()}>{t("signOut")}</button>
        </>
      )}
      {!session && invite.hasAccount && (
        <>
          <p>{t("signInFirst", { email: invite.email })}</p>
          <Link className="btn" href={`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`}>{t("signIn")}</Link>
        </>
      )}
      {!session && !invite.hasAccount && (
        <form onSubmit={register} lang={locale}>
          <div className="fd">
            <label htmlFor="i-name">{ta("name")}</label>
            <div className="inp"><input id="i-name" name="name" required minLength={2} maxLength={80} autoComplete="name" defaultValue={invite.name} /></div>
          </div>
          <div className="fd">
            <label htmlFor="i-email">{ta("email")}</label>
            <div className="inp"><input id="i-email" type="email" dir="ltr" value={invite.email} readOnly /></div>
            <span className="er hint">{t("emailFixed")}</span>
          </div>
          <div className="fd">
            <label htmlFor="i-pass">{ta("password")}</label>
            <div className="inp"><input id="i-pass" name="password" type="password" dir="ltr" required minLength={10} autoComplete="new-password" /></div>
            <span className="er hint">{ta("hint")}</span>
          </div>
          <button className="btn" disabled={busy}>{t("join")}</button>
        </form>
      )}
      {error && <p className="pb" role="alert">{error}</p>}
    </div>
  );
}

function Notice({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="msg">
      <h1>{title}</h1>
      <p>{text}</p>
      {children}
    </div>
  );
}
