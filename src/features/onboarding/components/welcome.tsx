"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import "@/styles/pages/welcome.css";
import { INFO_CARDS, pick, QUESTIONS, saveAnswers, tourAction, type Onboarding, type Question } from "../content";

type Answers = Record<string, unknown>;

/** The first thing a new owner sees: a few facts about CoSpace, a few questions about their space, then the tour. */
export function Welcome() {
  const t = useTranslations("welcome");
  const locale = useLocale();
  const router = useRouter();
  const total = INFO_CARDS.length + QUESTIONS.length + 1;
  const [at, setAt] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    // The welcome is for the first sign-in only, so it counts as seen as soon as it opens. "Welcome again" in the Help menu brings it back.
    void saveAnswers({}, true);
    void fetch("/api/v1/me/onboarding")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Onboarding | null) => live && d && setAnswers(d.answers ?? {}));
    return () => {
      live = false;
    };
  }, []);

  const card = INFO_CARDS[at];
  const q = QUESTIONS[at - INFO_CARDS.length];
  const last = at === total - 1;
  const head = useRef<HTMLHeadingElement>(null);
  // Each screen is a new card, so keyboard and screen reader users are taken to its heading.
  useEffect(() => head.current?.focus({ preventScroll: true }), [at]);

  const set = (key: string, v: unknown) => setAnswers((a) => ({ ...a, [key]: v }));
  const toggle = (key: string, v: string) => {
    const now = (answers[key] as string[] | undefined) ?? [];
    set(key, now.includes(v) ? now.filter((x) => x !== v) : [...now, v]);
  };
  const clean = (): Answers => Object.fromEntries(Object.entries(answers).filter(([, v]) => v !== "" && v !== undefined && !(Array.isArray(v) && !v.length)));
  const ready = !q || q.optional || q.type === "text" || (q.type === "number" ? Number(answers[q.answerKey]) > 0 : q.type === "multi" ? Boolean((answers[q.answerKey] as string[] | undefined)?.length) : Boolean(answers[q.answerKey]));

  const next = () => {
    if (q) void saveAnswers(clean());
    setAt((n) => Math.min(total - 1, n + 1));
  };
  const finish = async (tour: boolean) => {
    setBusy(true);
    setFailed(false);
    const saved = await saveAnswers(clean(), true);
    if (!saved?.ok) {
      setBusy(false);
      return setFailed(true);
    }
    if (!tour) await tourAction("skip");
    router.push(tour ? "/studio?tour=1" : "/studio");
  };

  const title = card ? pick(locale, card.titleEn, card.titleAr) : q ? pick(locale, q.titleEn, q.titleAr) : t("readyTitle");
  return (
    <main id="main" className="p-welcome">
      <div className="wbar" aria-hidden="true"><i style={{ width: `${((at + 1) / total) * 100}%` }} /></div>
      <form className="wcard" key={at} onSubmit={(e) => (e.preventDefault(), !last && ready && next())}>
        <p className="wcount">{t("count", { n: at + 1, total })}</p>
        <h1 className="xl" ref={head} tabIndex={-1}>{title}</h1>
        {card && <p className="wbody">{pick(locale, card.bodyEn, card.bodyAr)}</p>}
        {q && <Ask q={q} locale={locale} value={answers[q.answerKey]} set={(v) => set(q.answerKey, v)} toggle={(v) => toggle(q.answerKey, v)} />}
        {last && <p className="wbody">{t("readyText")}</p>}
        {failed && <p className="note bad" role="alert">{t("failed")}</p>}
        <div className="wbtns">
          {at > 0 && <button type="button" className="btn soft" onClick={() => setAt(at - 1)}>{t("back")}</button>}
          {!last && <button type="submit" className="btn" disabled={!ready}>{q?.optional && !ready ? t("skipQ") : t("next")}</button>}
          {last && (
            <>
              <button type="button" className="btn" disabled={busy} onClick={() => void finish(true)}>{t("startTour")}</button>
              <button type="button" className="btn soft" disabled={busy} onClick={() => void finish(false)}>{t("noTour")}</button>
            </>
          )}
        </div>
      </form>
    </main>
  );
}

function Ask({ q, locale, value, set, toggle }: { q: Question; locale: string; value: unknown; set: (v: unknown) => void; toggle: (v: string) => void }) {
  const help = pick(locale, q.helpEn, q.helpAr);
  const title = pick(locale, q.titleEn, q.titleAr);
  return (
    <div className="ask" role="group" aria-label={title}>
      {help && <p className="wbody">{help}</p>}
      {(q.type === "single" || q.type === "multi") && (
        <div className="opts">
          {q.options?.map((o) => {
            const on = q.type === "single" ? value === o.value : ((value as string[] | undefined) ?? []).includes(o.value);
            return (
              <button type="button" key={o.value} aria-pressed={on} onClick={() => (q.type === "single" ? set(o.value) : toggle(o.value))}>{pick(locale, o.en, o.ar)}</button>
            );
          })}
        </div>
      )}
      {q.type === "number" && <input className="wnum" type="number" inputMode="numeric" min={q.min} max={q.max} value={(value as number | undefined) ?? ""} onChange={(e) => set(e.target.value === "" ? undefined : Number(e.target.value))} aria-label={title} />}
      {q.type === "text" && <textarea className="wtext" rows={4} maxLength={q.max ?? 500} value={(value as string | undefined) ?? ""} onChange={(e) => set(e.target.value)} aria-label={title} />}
    </div>
  );
}
