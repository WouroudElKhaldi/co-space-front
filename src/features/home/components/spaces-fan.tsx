"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Photo } from "@/components/ui/photo";
import { Link } from "@/i18n/navigation";
import { money, type SpaceItem } from "@/features/spaces/components/types";

/** A row of spaces; the one you point at opens wide. */
export function SpacesFan({ spaces }: { spaces: SpaceItem[] }) {
  const t = useTranslations("home");
  const locale = useLocale();
  const [open, setOpen] = useState(0);
  return (
    <div className="fan rise">
      {spaces.map((s, i) => (
        <Link key={s.slug} href={`/spaces/${s.slug}`} className={i === open ? "open" : ""} onMouseEnter={() => setOpen(i)} onFocus={() => setOpen(i)}>
          {s.cover && <Photo src={s.cover.url} alt="" sizes="(max-width: 900px) 82vw, 40vw" />}
          {s.fromPriceCents != null && (
            <span className="live">
              {t("fromPrice", { price: money(s.fromPriceCents, s.currency, locale) })}
            </span>
          )}
          <span className="side">{s.name}</span>
          <div className="nm">
            <h3 className="md">{s.name}</h3>
            <p>{s.description}</p>
          </div>
        </Link>
      ))}
    </div>
  );
}
