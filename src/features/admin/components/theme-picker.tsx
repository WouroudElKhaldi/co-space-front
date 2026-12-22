"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { isThemeId, THEMES, type ThemeId } from "@/content/themes";

const root = () => document.documentElement;
const showTheme = (id: string) => {
  root().dataset.palette = id;
};
const rememberSaved = (id: string) => {
  root().dataset.saved = id;
};

/** Choose the colours of the whole site. A click previews it at once; "Save" makes it the site's look for everyone. */
export function ThemePicker() {
  const t = useTranslations("admin.settings");
  const locale = useLocale();
  const [saved, setSaved] = useState<ThemeId>("ember");
  const [picked, setPicked] = useState<ThemeId>("ember");
  const [state, setState] = useState<"idle" | "saving" | "done" | "error">("idle");

  useEffect(() => {
    let live = true;
    fetch("/api/v1/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { theme?: string } | null) => {
        if (!live || !isThemeId(d?.theme)) return;
        setSaved(d.theme);
        setPicked(d.theme);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  // Leaving the page puts the saved look back, so an unsaved preview never stays behind.
  useEffect(() => {
    rememberSaved(root().dataset.saved ?? root().dataset.palette ?? "ember");
    return () => showTheme(root().dataset.saved ?? "ember");
  }, []);

  const pick = (id: ThemeId) => {
    setPicked(id);
    setState("idle");
    showTheme(id);
  };
  const save = async () => {
    setState("saving");
    const res = await fetch("/api/v1/admin/settings", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ theme: picked }) }).catch(() => null);
    if (!res?.ok) return setState("error");
    setSaved(picked);
    rememberSaved(picked);
    setState("done");
  };

  return (
    <>
      <ul className="themes">
        {THEMES.map((th) => (
          <li key={th.id}>
            <button type="button" aria-pressed={picked === th.id} onClick={() => pick(th.id)}>
              <span className="mock" aria-hidden="true" style={{ background: th.swatch[0], color: th.swatch[1] }}>
                <i style={{ background: th.swatch[3], color: th.swatch[2] }}>
                  <u />
                  <u />
                  <u />
                </i>
                <span>
                  <strong>Aa</strong>
                  <b style={{ background: th.swatch[2] }}>CoSpace</b>
                </span>
              </span>
              <span className="tname">{locale === "ar" ? th.ar : th.en}</span>
              {th.id === saved ? <span className="st approved">{t("live")}</span> : picked === th.id ? <span className="st pending">{t("preview")}</span> : null}
            </button>
          </li>
        ))}
      </ul>
      <div className="themebar">
        <button className="btn" disabled={picked === saved || state === "saving"} onClick={() => void save()}>{state === "saving" ? t("saving") : t("save")}</button>
        <button className="btn soft" disabled={picked === saved} onClick={() => pick(saved)}>{t("undo")}</button>
        <p role="status" className={state === "error" ? "note bad" : "note"}>{state === "done" ? t("saved") : state === "error" ? t("failed") : picked === saved ? "" : t("unsaved")}</p>
      </div>
    </>
  );
}
