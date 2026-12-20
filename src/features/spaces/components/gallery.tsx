"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Photo } from "@/components/ui/photo";
import type { SpaceDetail } from "./detail-types";
import { altOf } from "./types";

type Shot = { id: string; url: string; roomId: string | null; alt: string };
export type GalleryOpen = { roomId: string | null; index: number | null; k: number };
type Props = { space: SpaceDetail; name: string; open: GalleryOpen | null; onClose: () => void };
type Close = { close: () => void };

/** The dialog. Its contents start fresh each time it is opened. */
export function Gallery({ space, name, open, onClose }: Props) {
  const t = useTranslations("space");
  const locale = useLocale();
  const box = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = box.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={box} className="gal" aria-label={t("gallery.title")} dir={locale === "ar" ? "rtl" : "ltr"} onClose={onClose} onClick={(e) => e.target === box.current && box.current.close()}>
      {open && <GalleryBody key={open.k} space={space} name={name} start={open} close={() => box.current?.close()} />}
    </dialog>
  );
}

function GalleryBody({ space, name, start, close }: { space: SpaceDetail; name: string; start: GalleryOpen } & Close) {
  const t = useTranslations("space");
  const locale = useLocale();
  const [filter, setFilter] = useState<string | null>(start.roomId);
  const [cur, setCur] = useState<number | null>(start.index);
  const rooms = useMemo(() => space.floors.flatMap((f) => f.rooms), [space.floors]);
  const all = useMemo<Shot[]>(() => {
    const seen = new Set<string>();
    const shots: Shot[] = [];
    const add = (p: { id: string; url: string; roomId: string | null } & Parameters<typeof altOf>[0]) => {
      if (seen.has(p.id)) return;
      seen.add(p.id);
      shots.push({ id: p.id, url: p.url, roomId: p.roomId, alt: altOf(p, locale) });
    };
    space.gallery.forEach(add);
    rooms.forEach((r) => r.images.forEach(add));
    return shots;
  }, [space.gallery, rooms, locale]);

  const list = filter ? all.filter((s) => s.roomId === filter) : all;
  const label = (roomId: string | null) => {
    const r = rooms.find((x) => x.id === roomId);
    return r ? ((locale === "ar" && r.nameAr) || r.nameEn) : name;
  };
  const withPhotos = rooms.filter((r) => all.some((s) => s.roomId === r.id));

  const step = (n: number) => setCur((c) => (c == null ? c : (c + n + list.length) % list.length));
  const shot = cur != null ? list[cur] : null;
  const rtl = locale === "ar";

  return (
    <div
      onKeyDown={(e) => {
        if (cur == null) return;
        if (e.key === "ArrowRight") step(rtl ? -1 : 1);
        if (e.key === "ArrowLeft") step(rtl ? 1 : -1);
      }}
    >
      {!shot && (
        <>
          <div className="gt">
            <h2>{name}</h2>
            <div className="chips">
              <button aria-pressed={!filter} onClick={() => setFilter(null)}>
                {t("gallery.all")} <span className="num">{all.length}</span>
              </button>
              {withPhotos.map((r) => (
                <button key={r.id} aria-pressed={filter === r.id} onClick={() => setFilter(r.id)}>
                  {label(r.id)}
                </button>
              ))}
            </div>
            <button className="xx" aria-label={t("gallery.close")} onClick={() => close()}>
              ×
            </button>
          </div>
          <div className="gg">
            {list.map((s, i) => (
              <button key={s.id} aria-label={s.alt || label(s.roomId)} onClick={() => setCur(i)} style={{ position: "relative" }}>
                <Photo src={s.url} alt="" sizes="(max-width: 700px) 50vw, 22rem" />
                <span>{label(s.roomId)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {shot && (
        <div className="one">
          <div className="gt">
            <span>
              <b style={{ fontSize: "1.3rem" }}>{label(shot.roomId)}</b> &nbsp;
              <span className="num">
                {cur! + 1} / {list.length}
              </span>
            </span>
            <span style={{ display: "flex", gap: ".6rem", alignItems: "center" }}>
              <button className="btn soft" style={{ minHeight: "2.9rem" }} onClick={() => setCur(null)}>
                {t("gallery.allPhotos")}
              </button>
              <button className="xx" aria-label={t("gallery.close")} onClick={() => close()}>
                ×
              </button>
            </span>
          </div>
          <div className="im" style={{ position: "relative" }}>
            <Photo src={shot.url} alt={shot.alt} sizes="100vw" priority />
            {list.length > 1 && (
              <>
                <button className="pv" aria-label={t("gallery.prev")} onClick={() => step(-1)}>
                  <Icon name="left" flip />
                </button>
                <button className="nx" aria-label={t("gallery.next")} onClick={() => step(1)}>
                  <Icon name="right" flip />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
