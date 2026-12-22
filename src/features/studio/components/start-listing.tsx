"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { send } from "@/components/send";
import { Icon } from "@/components/ui/icon";
import { useRouter } from "@/i18n/navigation";
import { CITIES, STEP_ICON } from "../listing";

/** The first screen of listing a space: a name and a city, which start a draft. Beside it, what the next steps will ask. */
export function StartListing() {
  const t = useTranslations("studio.setup");
  const tc = useTranslations("cities");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const start = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    const res = await send<{ slug: string }>("/api/v1/spaces", "POST", { draft: true, name: String(f.get("name")).trim(), citySlug: f.get("city") });
    if (res.ok) return router.push(`/studio/${res.body.slug}/setup?step=where`);
    if (res.status === 401) return router.push("/sign-in?next=/studio/new");
    setError(res.status === 429 ? t("tooMany") : (res.message ?? t("failed")));
    setBusy(false);
  };

  // Each line is also where the guided tour points when it explains that step.
  const next = [
    { step: "where", tour: ["new-address", "new-pin"] },
    { step: "describe", tour: ["new-description"] },
    { step: "photos" },
    { step: "rooms" },
    { step: "hours", tour: ["new-hours"] },
    { step: "booking", tour: ["new-mode"] },
    { step: "contact", tour: ["new-contact"] },
    { step: "publish", tour: ["new-submit"] },
  ] as { step: keyof typeof STEP_ICON; tour?: string[] }[];

  return (
    <div className="start">
      <form className="sform panel" onSubmit={start} data-tour="new-basics">
        <label data-tour="new-name">
          {t("name")}
          <input name="name" required minLength={2} maxLength={100} placeholder={t("nameHint")} />
        </label>
        <label data-tour="new-city">
          {t("city")}
          <select name="city">
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {tc(c)}
              </option>
            ))}
          </select>
        </label>
        {error && (
          <p className="note bad" role="alert">
            {error}
          </p>
        )}
        <button className="btn" disabled={busy}>
          {busy ? t("starting") : t("start")}
          <Icon name="arrow" flip />
        </button>
        <p className="hint">{t("startHint")}</p>
      </form>
      <section className="panel ahead">
        <h2>{t("aheadTitle")}</h2>
        <ol>
          {next.map(({ step, tour }) => (
            <li key={step} data-tour={tour?.[0]}>
              <Icon name={STEP_ICON[step]} />
              <span data-tour={tour?.[1]}>
                <b>{t(`${step}.short`)}</b>
                <small>{t(`${step}.ask`)}</small>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
