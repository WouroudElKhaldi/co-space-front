"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { signOut } from "@/lib/auth-client";
import { useMe } from "./use-me";

/** Name, language, and the way out: deleting the account. */
export function AccountForm() {
  const t = useTranslations("account.me");
  const router = useRouter();
  const me = useMe(true);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [del, setDel] = useState<"closed" | "open" | "working">("closed");
  const [error, setError] = useState("");

  if (!me) return <p className="note" aria-busy="true">{t("loading")}</p>;

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState("saving");
    const res = await fetch("/api/v1/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: String(f.get("name")).trim(), locale: String(f.get("locale")) }) }).catch(() => null);
    setState(res?.ok ? "saved" : "error");
  };

  const remove = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password") ?? "");
    setDel("working");
    setError("");
    const res = await fetch("/api/v1/me", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }) }).catch(() => null);
    if (res?.ok) {
      await signOut().catch(() => {});
      return router.replace("/");
    }
    setDel("open");
    setError(res?.status === 403 ? t("wrongPassword") : res?.status === 409 ? t("hasSpaces") : res?.status === 400 ? t("noPassword") : t("failed"));
  };

  return (
    <div className="sform">
      <form className="sform" onSubmit={save}>
        <fieldset data-tour="account-details">
          <legend>{t("details")}</legend>
          <label>{t("name")}<input name="name" defaultValue={me.name} required maxLength={80} /></label>
          <label>{t("email")}<input value={me.email} readOnly disabled /></label>
          <label>
            {t("language")}
            <select data-tour="account-language" name="locale" defaultValue={me.locale === "ar" ? "ar" : "en"}>
              <option value="en">English</option>
              <option value="ar">العربية</option>
            </select>
          </label>
        </fieldset>
        <div className="savebar">
          <button className="btn" disabled={state === "saving"}>{t("save")}</button>
          <span className={state === "error" ? "note bad" : "note"} role="status">{state === "saved" ? t("saved") : state === "error" ? t("failed") : t("languageHint")}</span>
        </div>
      </form>

      <section className="danger" data-tour="account-delete">
        <h2 className="md">{t("deleteTitle")}</h2>
        <p>{t("deleteText")}</p>
        {del === "closed" ? (
          <button className="btn soft" onClick={() => setDel("open")}>{t("deleteStart")}</button>
        ) : (
          <form className="sform" onSubmit={remove}>
            <label>{t("password")}<input name="password" type="password" required autoComplete="current-password" /></label>
            {error && <p className="note bad" role="alert">{error}</p>}
            <div className="savebar">
              <button className="btn" disabled={del === "working"}>{t("deleteConfirm")}</button>
              <button type="button" className="btn soft" onClick={() => (setDel("closed"), setError(""))}>{t("keep")}</button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
