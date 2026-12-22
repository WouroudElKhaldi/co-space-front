"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { DB_ROOM_TYPE, ROOM_KINDS, type RoomKind } from "@/components/floor-plan/room-kinds";
import { Icon } from "@/components/ui/icon";
import { Photo } from "@/components/ui/photo";
import { ROOM_PHOTO } from "@/content/photos";
import { SpaceCard } from "./space-card";
import { SpacesMap } from "./spaces-map";
import type { SpaceItem } from "./types";
import { useSaved } from "./use-saved";

const CITIES = ["beirut", "tripoli", "byblos", "batroun"] as const;
type Sort = "ours" | "cheap" | "rated";

type Props = { spaces: SpaceItem[]; initialCity: string; initialKind: RoomKind | "" };

export function SpacesBrowser({ spaces, initialCity, initialKind }: Props) {
  const t = useTranslations("spaces");
  const tc = useTranslations("cities");
  const tp = useTranslations("plan");
  const [city, setCity] = useState(initialCity);
  const [kind, setKind] = useState<RoomKind | "">(initialKind);
  const [sort, setSort] = useState<Sort>("ours");
  const [hot, setHot] = useState<string | null>(null);
  const [showMap, setShowMap] = useState(false);
  const { saved, toggle } = useSaved();

  const shown = useMemo(() => {
    const list = spaces.filter((s) => (!city || s.city.slug === city) && (!kind || s.roomTypes.includes(DB_ROOM_TYPE[kind])));
    if (sort === "cheap") list.sort((a, b) => (a.fromPriceCents ?? Infinity) - (b.fromPriceCents ?? Infinity));
    if (sort === "rated") list.sort((a, b) => b.rating.average - a.rating.average);
    return list;
  }, [spaces, city, kind, sort]);

  const count = (c: string) => spaces.filter((s) => !c || s.city.slug === c).length;

  return (
    <>
      <div className="cover">
        <div className="pic">
          <Photo src={ROOM_PHOTO.open} sizes="100vw" priority />
        </div>
        <h1 className="xl">{t("title")}</h1>
        <div className="chips">
          {(["", ...CITIES] as const).map((c) => (
            <button key={c} aria-pressed={c === city} onClick={() => setCity(c)}>
              {c ? tc(c) : tc("all")}
              <small className="num">{count(c)}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="kinds">
        {ROOM_KINDS.map((k) => (
          <button key={k} aria-pressed={k === kind} onClick={() => setKind(kind === k ? "" : k)}>
            <span className="th" style={{ position: "relative" }}>
              <Photo src={ROOM_PHOTO[k]} sizes="12rem" />
            </span>
            <span>{tp(`kinds.${k}`)}</span>
          </button>
        ))}
      </div>
      <div className="bar2">
        <p aria-live="polite">{shown.length ? (kind ? t("countWith", { count: shown.length, room: tp(`kinds.${kind}`) }) : t("count", { count: shown.length })) : t("nothing")}</p>
        <div>
          <select aria-label={t("sort")} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="ours">{t("sorts.ours")}</option>
            <option value="cheap">{t("sorts.cheap")}</option>
            <option value="rated">{t("sorts.rated")}</option>
          </select>
        </div>
      </div>
      <div className={`two ${showMap ? "m-on" : ""}`}>
        <div className="ls">
          {shown.map((s) => (
            <SpaceCard key={s.slug} space={s} saved={saved.has(s.slug)} onSave={toggle} onHover={setHot} hot={hot === s.slug} />
          ))}
        </div>
        <div id="mapw">
          <div id="map">
            <SpacesMap spaces={shown} hot={hot} onHover={setHot} visible={showMap} />
          </div>
        </div>
      </div>
      <button className="btn sw" onClick={() => setShowMap(!showMap)}>
        <Icon name={showMap ? "list" : "map"} />
        {showMap ? t("list") : t("map")}
      </button>
    </>
  );
}

