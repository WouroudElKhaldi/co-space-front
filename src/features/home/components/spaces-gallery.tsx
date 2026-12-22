"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef } from "react";
import { Icon } from "@/components/ui/icon";
import { Photo } from "@/components/ui/photo";
import { Link } from "@/i18n/navigation";
import { money, type SpaceItem } from "@/features/spaces/components/types";

/** Tall photos of a few spaces in one long row that runs off the edge of the screen. */
export function SpacesGallery({ spaces, title }: { spaces: SpaceItem[]; title: string }) {
  const t = useTranslations("home");
  const locale = useLocale();
  const row = useRef<HTMLUListElement>(null);
  const move = (d: number) => {
    const el = row.current;
    const step = (el?.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0;
    el?.scrollBy({ left: d * step * (document.dir === "rtl" ? -1 : 1), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  return (
    <>
      <div className="split rise">
        <h2 className="lg">{title}</h2>
        <div className="ctl">
          <Link className="more" href="/spaces">
            <span>{t("today.all")}</span>
          </Link>
          <button type="button" aria-label={t("today.prev")} onClick={() => move(-1)}>
            <Icon name="back" flip />
          </button>
          <button type="button" aria-label={t("today.next")} onClick={() => move(1)}>
            <Icon name="arrow" flip />
          </button>
        </div>
      </div>
      <ul className="gal" ref={row}>
        {spaces.map((s, i) => (
          <li key={s.slug}>
            <Link href={`/spaces/${s.slug}`}>
              <div className="rise open" style={{ "--i": Math.min(i, 3) } as React.CSSProperties}>
                <div className="ph">{s.cover && <Photo src={s.cover.url} sizes="(max-width: 900px) 78vw, 34vw" />}</div>
              </div>
              <h3>{s.name}</h3>
              <p>
                <span>{locale === "ar" ? s.city.nameAr : s.city.nameEn}</span>
                {s.fromPriceCents != null && <span>{t("fromPrice", { price: money(s.fromPriceCents, s.currency, locale) })}</span>}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
