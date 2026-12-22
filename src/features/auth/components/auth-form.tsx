"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { signIn, signUp, requestPasswordReset, resetPassword } from "@/lib/auth-client";
import { Link, useRouter } from "@/i18n/navigation";

const ICONS = {
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0",
  mail: "M4 6h16v12H4zM4 7l8 6 8-6",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
} as const;
const Icon = ({ name }: { name: keyof typeof ICONS }) => (
  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>
);

export type AuthMode = "sign-in" | "sign-up" | "forgot" | "reset";
type Props = { mode: AuthMode; next?: string; token?: string; tokenError?: boolean; google: boolean };

/** Only a path on this site: no other host, no backslash tricks, no control characters. */
const safe = (next?: string) => (next && /^\/(?![/\\])[^\u0000-\u001f\\]*$/.test(next) ? next : "/");

export function AuthForm({ mode, next, token, tokenError, google }: Props) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [errors, setErrors] = useState<Partial<Record<"name" | "email" | "password", string>>>({});
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [problem, setProblem] = useState("");
  const [show, setShow] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  if (mode === "reset" && (!token || tokenError)) {
    return (
      <div className="msg">
        <h1>{t("reset.badTitle")}</h1>
        <p>{t("reset.bad")}</p>
        <Link className="btn" href="/forgot-password">
          {t("forgot.title")}
        </Link>
      </div>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const found: typeof errors = {};
    if (mode === "sign-up" && !f.name.trim()) found.name = t("errors.empty");
    if (mode !== "reset" && !/^\S+@\S+\.\S+$/.test(f.email.trim())) found.email = t("errors.email");
    if (mode !== "forgot" && (mode === "sign-in" ? !f.password : f.password.length < 10)) found.password = mode === "sign-in" ? t("errors.empty") : t("errors.short");
    setErrors(found);
    setProblem("");
    if (Object.keys(found).length) return;

    setState("sending");
    const email = f.email.trim();
    let error: { code?: string; message?: string; status?: number } | null | undefined;
    try {
      if (mode === "sign-in") ({ error } = await signIn.email({ email, password: f.password }));
      if (mode === "sign-up") ({ error } = await signUp.email({ name: f.name.trim(), email, password: f.password, locale, callbackURL: `/${locale}` } as Parameters<typeof signUp.email>[0]));
      if (mode === "forgot") ({ error } = await requestPasswordReset({ email, redirectTo: `/${locale}/reset-password` }));
      if (mode === "reset") ({ error } = await resetPassword({ newPassword: f.password, token: token! }));
    } catch {
      error = { message: "network" };
    }
    if (!error) {
      if (mode === "sign-in") {
        // A new owner meets the welcome screen first.
        const me = (await fetch("/api/v1/me").then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { onboarding?: { show?: boolean } } | null;
        return router.push(me?.onboarding?.show ? "/welcome" : safe(next));
      }
      return setState("done");
    }
    setState("idle");
    const code = error.code ?? "";
    setProblem(code === "EMAIL_NOT_VERIFIED" ? t("errors.unverified") : code === "INVALID_EMAIL_OR_PASSWORD" ? t("errors.wrong") : code === "USER_ALREADY_EXISTS" || code.includes("ALREADY_EXISTS") ? t("errors.exists") : error.status === 429 ? t("errors.tooMany") : t("errors.failed"));
  }

  if (state === "done") {
    return (
      <div className="msg" role="status">
        <h1>{t(`${mode === "sign-up" ? "signUp" : mode === "forgot" ? "forgot" : "reset"}.doneTitle`)}</h1>
        <p>{t(`${mode === "sign-up" ? "signUp" : mode === "forgot" ? "forgot" : "reset"}.done`, { email: f.email.trim() })}</p>
        {mode === "reset" && (
          <Link className="btn" href="/sign-in">
            {t("signIn.title")}
          </Link>
        )}
      </div>
    );
  }

  const key = mode === "sign-in" ? "signIn" : mode === "sign-up" ? "signUp" : mode;
  return (
    <form onSubmit={submit} noValidate>
      <h1>{t(`${key}.title`)}</h1>
      <p className="lead">{t(`${key}.lead`)}</p>
      {google && (mode === "sign-in" || mode === "sign-up") && (
        <>
          <button type="button" className="btn soft wide" onClick={() => signIn.social({ provider: "google", callbackURL: `/${locale}${safe(next) === "/" ? "" : safe(next)}` })}>
            {t("google")}
          </button>
          <p className="or">
            <span>{t("or")}</span>
          </p>
        </>
      )}
      {mode === "sign-up" && (
        <div className="fd">
          <label htmlFor="a-name">{t("name")}</label>
          <div className="inp"><Icon name="user" /><input id="a-name" value={f.name} onChange={set("name")} autoComplete="name" aria-invalid={Boolean(errors.name)} /></div>
          <span className="er">{errors.name}</span>
        </div>
      )}
      {mode !== "reset" && (
        <div className="fd">
          <label htmlFor="a-email">{t("email")}</label>
          <div className="inp"><Icon name="mail" /><input id="a-email" type="email" dir="ltr" value={f.email} onChange={set("email")} autoComplete="email" aria-invalid={Boolean(errors.email)} /></div>
          <span className="er">{errors.email}</span>
        </div>
      )}
      {mode !== "forgot" && (
        <div className="fd">
          <label htmlFor="a-pass">{mode === "reset" ? t("newPassword") : t("password")}</label>
          <div className="inp">
            <Icon name="lock" />
            <input id="a-pass" type={show ? "text" : "password"} dir="ltr" value={f.password} onChange={set("password")} autoComplete={mode === "sign-in" ? "current-password" : "new-password"} aria-invalid={Boolean(errors.password)} />
            <button type="button" className="eye" aria-pressed={show} aria-label={t("showPassword")} onClick={() => setShow((v) => !v)}>{show ? t("hide") : t("show")}</button>
          </div>
          <span className={errors.password ? "er" : "er hint"}>{errors.password || (mode !== "sign-in" ? t("hint") : "")}</span>
        </div>
      )}
      <button className="btn" disabled={state === "sending"}>
        {state === "sending" ? t("sending") : t(`${key}.submit`)}
      </button>
      <p className="pb" role="alert">
        {problem}
      </p>
      <p className="alt">
        {mode === "sign-in" && (
          <>
            <Link href="/forgot-password">{t("signIn.forgot")}</Link>
            <span>
              {t("signIn.new")} <Link href={`/sign-up${next ? `?next=${encodeURIComponent(next)}` : ""}`}>{t("signUp.title")}</Link>
            </span>
          </>
        )}
        {mode === "sign-up" && (
          <span>
            {t("signUp.have")} <Link href={`/sign-in${next ? `?next=${encodeURIComponent(next)}` : ""}`}>{t("signIn.title")}</Link>
          </span>
        )}
        {mode === "forgot" && <Link href="/sign-in">{t("signIn.title")}</Link>}
      </p>
    </form>
  );
}
