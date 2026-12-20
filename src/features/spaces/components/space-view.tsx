"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Photo } from "@/components/ui/photo";
import { Booking } from "./booking";
import type { SpaceDetail } from "./detail-types";
import { Gallery, type GalleryOpen } from "./gallery";
import { altOf } from "./types";

/** The photo mosaic, the quick facts and the booking section, which share one gallery. */
export function SpaceView({ space, name }: { space: SpaceDetail; name: string }) {
  const t = useTranslations("space");
  const locale = useLocale();
  const [open, setOpen] = useState<GalleryOpen | null>(null);

  const rooms = space.floors.flatMap((f) => f.rooms);
  const shots = useMemo(() => {
    const seen = new Set<string>();
    return [...space.gallery, ...rooms.flatMap((r) => r.images)].filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [space]);
  const nameOf = (id: string | null) => {
    const r = rooms.find((x) => x.id === id);
    return r ? (locale === "ar" && r.nameAr) || r.nameEn : name;
  };

  return (
    <>
      {shots.length > 0 && (
        <div className="wrap">
          <div className="pics">
            {shots.slice(0, 5).map((p, i) => (
              <button key={p.id} style={{ position: "relative" }} onClick={() => setOpen({ roomId: null, index: i, k: Date.now() })}>
                <Photo src={p.url} alt={altOf(p, locale)} priority={i === 0} sizes={i ? "(max-width: 900px) 50vw, 24vw" : "(max-width: 900px) 100vw, 50vw"} />
                {i < 4 && <span>{nameOf(p.roomId)}</span>}
              </button>
            ))}
            <button className="all" onClick={() => setOpen({ roomId: null, index: null, k: Date.now() })}>
              <Icon name="photo" />
              {t("gallery.showAll", { count: shots.length })}
            </button>
          </div>
        </div>
      )}

      <ul className="facts">
        <li>{t("facts.floors", { count: space.floors.length })}</li>
        <li>{t("facts.rooms", { count: rooms.length })}</li>
        {space.amenities.slice(0, 4).map((a) => (
          <li key={a.slug}>{locale === "ar" ? a.nameAr : a.nameEn}</li>
        ))}
      </ul>

      <Booking
        space={space}
        onGallery={(roomId) => {
          const own = rooms.find((r) => r.id === roomId)?.images ?? [];
          setOpen({ roomId: own.length ? roomId : null, index: own.length ? 0 : null, k: Date.now() });
        }}
      />
      <Gallery space={space} name={name} open={open} onClose={() => setOpen(null)} />
    </>
  );
}
