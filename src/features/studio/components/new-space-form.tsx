"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { PinPicker } from "./pin-picker";

const CITIES = {
  beirut: [33.8938, 35.5018],
  tripoli: [34.4367, 35.8497],
  byblos: [34.123, 35.6519],
  batroun: [34.2553, 35.6586],
} as const;
type City = keyof typeof CITIES;

const DAYS = [1, 2, 3, 4, 5, 6, 0] as const;
type Day = { on: boolean; from: string; to: string };
const initialDays = (): Record<number, Day> => Object.fromEntries(DAYS.map((d) => [d, { on: d >= 1 && d <= 5, from: "08:00", to: "20:00" }]));

/** Lists a space: the basics, a pin on the map and the opening hours. It goes to the team to check before it appears. */
export function NewSpaceForm() {
  const t = useTranslations("studio.new");
  const tc = useTranslations("cities");
  const locale = useLocale();
  const router = useRouter();
  const [city, setCity] = useState<City>("beirut");
  const [pos, setPos] = useState<[number, number]>([...CITIES.beirut]);
  const [days, setDays] = useState(initialDays);
  const [state, setState] = useState<"idle" | "sending" | "error">("idle");
  const [error, setError] = useState("");
  const dayName = (d: number) => new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 7 + d)));

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim();
    const hours = DAYS.filter((d) => days[d]!.on).map((d) => ({ weekday: d, opensAt: days[d]!.from, closesAt: days[d]!.to }));
    setState("sending");
    const res = await fetch("/api/v1/spaces", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        citySlug: city,
        name: text("name"),
        nameAr: text("nameAr") || undefined,
        description: text("description"),
        descriptionAr: text("descriptionAr") || undefined,
        address: text("address"),
        lat: pos[0],
        lng: pos[1],
        phone: text("phone") || null,
        email: text("email") || null,
        bookingMode: text("mode") === "instant" ? "instant" : "approval",
        openingHours: hours,
      }),
    }).catch(() => null);
    if (res?.status === 401) return router.push("/sign-in?next=/studio/new");
    if (!res?.ok) {
      const body = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
      setError(res?.status === 429 ? t("tooMany") : (body?.error?.message ?? t("failed")));
      return setState("error");
    }
    router.push("/studio");
  };

  return (
    <form className="sform" onSubmit={submit}>
      <fieldset data-tour="new-basics">
        <legend>{t("basics")}</legend>
        <label data-tour="new-name">{t("name")}<input name="name" required minLength={2} maxLength={100} /></label>
        <label>{t("nameAr")}<input name="nameAr" dir="rtl" maxLength={100} /></label>
        <label data-tour="new-description">{t("description")}<textarea name="description" rows={4} maxLength={2000} /></label>
        <label>{t("descriptionAr")}<textarea name="descriptionAr" dir="rtl" rows={4} maxLength={2000} /></label>
      </fieldset>

      <fieldset>
        <legend>{t("where")}</legend>
        <label data-tour="new-city">
          {t("city")}
          <select value={city} onChange={(e) => (setCity(e.target.value as City), setPos([...CITIES[e.target.value as City]]))}>
            {(Object.keys(CITIES) as City[]).map((c) => <option key={c} value={c}>{tc(c)}</option>)}
          </select>
        </label>
        <label data-tour="new-address">{t("address")}<input name="address" required minLength={3} maxLength={200} /></label>
        <p className="hint" data-tour="new-pin">{t("pin")}</p>
        <PinPicker lat={pos[0]} lng={pos[1]} onPick={(la, lo) => setPos([la, lo])} label={t("pinLabel")} />
      </fieldset>

      <fieldset data-tour="new-contact">
        <legend>{t("contact")}</legend>
        <label>{t("phone")}<input name="phone" type="tel" maxLength={40} /></label>
        <label>{t("email")}<input name="email" type="email" maxLength={200} /></label>
      </fieldset>

      <fieldset data-tour="new-hours">
        <legend>{t("hours")}</legend>
        <div className="hrs">
          {DAYS.map((d) => (
            <div key={d} className="hr">
              <label className="on"><input type="checkbox" checked={days[d]!.on} onChange={(e) => setDays({ ...days, [d]: { ...days[d]!, on: e.target.checked } })} /> {dayName(d)}</label>
              <input type="time" aria-label={t("opens")} value={days[d]!.from} disabled={!days[d]!.on} onChange={(e) => setDays({ ...days, [d]: { ...days[d]!, from: e.target.value } })} />
              <input type="time" aria-label={t("closes")} value={days[d]!.to} disabled={!days[d]!.on} onChange={(e) => setDays({ ...days, [d]: { ...days[d]!, to: e.target.value } })} />
            </div>
          ))}
        </div>
      </fieldset>

      <fieldset data-tour="new-mode">
        <legend>{t("modeTitle")}</legend>
        <label className="radio"><input type="radio" name="mode" value="approval" defaultChecked /> <span><b>{t("approval")}</b>{t("approvalText")}</span></label>
        <label className="radio"><input type="radio" name="mode" value="instant" /> <span><b>{t("instant")}</b>{t("instantText")}</span></label>
      </fieldset>

      <p className="hint">{t("review")}</p>
      {state === "error" && <p className="note bad" role="alert">{error}</p>}
      <button className="btn" data-tour="new-submit" disabled={state === "sending"}>{state === "sending" ? t("sending") : t("submit")}</button>
    </form>
  );
}
