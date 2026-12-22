"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Photo } from "@/components/ui/photo";
import { money } from "@/features/spaces/components/types";
import { Link } from "@/i18n/navigation";

export type Slide = { slug: string; name: string; cityEn: string; cityAr: string; fromCents: number | null; currency: string; url: string };

const EVERY_MS = 5500;
const POINTS = ["seat", "pay", "cancel"] as const;

/** The picture side of the sign-in pages: real spaces fading into one another, with what you get. */
export function AuthAside({ slides }: { slides: Slide[] }) {
  const t = useTranslations("auth.aside");
  const locale = useLocale();
  const [at, setAt] = useState(0);

  useEffect(() => {
    if (slides.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setAt((n) => (n + 1) % slides.length), EVERY_MS);
    return () => clearInterval(id);
  }, [slides.length]);

  const now = slides[at];

  return (
    <aside className="aside" aria-label={t("title")}>
      <div className="pic">
        {slides.map((s, i) => (
          <div key={s.slug} className={`slide ${i === at ? "on" : ""}`} aria-hidden={i !== at}>
            <Photo src={s.url} sizes="(max-width: 900px) 100vw, 55vw" priority={i === 0} />
          </div>
        ))}
        {now && (
          <Link className="peek" href={`/spaces/${now.slug}`} key={now.slug}>
            <b>{now.name}</b>
            <span>
              {locale === "ar" ? now.cityAr : now.cityEn}
              {now.fromCents !== null && <>, {t("from", { price: money(now.fromCents, now.currency) })}</>}
            </span>
          </Link>
        )}
      </div>
      <div className="over">
        <h2>{t("title")}</h2>
        <ul className="pts">
          {POINTS.map((k) => (
            <li key={k}>{t(`points.${k}`)}</li>
          ))}
        </ul>
        {slides.length > 1 && (
          <div className="dots" aria-hidden="true">
            {slides.map((s, i) => <button key={s.slug} tabIndex={-1} className={i === at ? "on" : ""} onClick={() => setAt(i)} />)}
          </div>
        )}
      </div>
    </aside>
  );
}
