"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { FloorPlan } from "@/components/floor-plan/floor-plan";
import { toPlanFloor } from "@/components/floor-plan/from-space";
import type { DetailFloor } from "@/features/spaces/components/detail-types";
import { Link, useRouter } from "@/i18n/navigation";

/** One real floor plan, with a switch for the floors. Tapping a room opens the space. */
export function InsidePlan({ floors, slug, children }: { floors: DetailFloor[]; slug: string; children: React.ReactNode }) {
  const t = useTranslations("home");
  const locale = useLocale();
  const router = useRouter();
  const [ix, setIx] = useState(0);
  const plans = useMemo(() => floors.map((f) => toPlanFloor(f as never, locale)), [floors, locale]);
  // A few rooms are shown as taken so the picture reads as a place in use.
  const view = useMemo(() => ({ full: new Set(plans[ix]!.rooms.filter((_, i) => i % 3 === 1).map((r) => r.id)) }), [plans, ix]);

  return (
    <>
      <div className="rise">
        {children}
        <div className="flo chips">
          {floors.map((f, i) => (
            <button key={f.id} aria-pressed={i === ix} onClick={() => setIx(i)}>
              {(locale === "ar" && f.nameAr) || f.nameEn}
            </button>
          ))}
        </div>
        <Link className="btn" href={`/spaces/${slug}`}>
          {t("inside.cta")}
        </Link>
      </div>
      <div className="pane rise">
        <FloorPlan floor={plans[ix]!} floorKey={floors[ix]!.id} label={t("planLabel")} view={view} onRoom={() => router.push(`/spaces/${slug}`)} />
      </div>
    </>
  );
}
