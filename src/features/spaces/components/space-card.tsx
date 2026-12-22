"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { KIND_INFO, ROOM_KINDS, kindFromDb } from "@/components/floor-plan/room-kinds";
import { Icon } from "@/components/ui/icon";
import { Photo } from "@/components/ui/photo";
import { Link } from "@/i18n/navigation";
import { altOf, money, type SpaceItem } from "./types";

const level = (b: number) => (b > 0.66 ? 2 : b > 0.33 ? 1 : 0);

type Props = { space: SpaceItem; saved: boolean; onSave: (slug: string) => void; onHover: (slug: string | null) => void; hot: boolean; wide?: boolean };

export function SpaceCard({ space, saved, onSave, onHover, hot, wide }: Props) {
  const t = useTranslations("spaces");
  const tp = useTranslations("plan");
  const locale = useLocale();
  const [at, setAt] = useState(0);
  // The other photos are only fetched once someone reaches for this card.
  const [awake, setAwake] = useState(false);
  const photos = space.photos.length ? space.photos : space.cover ? [space.cover] : [];
  const step = (d: number) => setAt((at + d + photos.length) % photos.length);
  const kinds = [...new Set(space.roomTypes.map(kindFromDb))].sort((a, b) => ROOM_KINDS.indexOf(a) - ROOM_KINDS.indexOf(b));
  const hours = space.busyToday;

  return (
    <article className={`sp ${hot ? "hot" : ""}`} onPointerEnter={() => setAwake(true)} onFocus={() => setAwake(true)} onMouseEnter={() => onHover(space.slug)} onMouseLeave={() => onHover(null)}>
      <div className="car">
        {photos.map(
          (p, j) =>
            (awake || j === at) && <Photo key={`${p.url}-${j}`} src={p.url} alt={j === at ? altOf(p, locale) : ""} className={j === at ? "on" : ""} sizes={`(max-width: 900px) 100vw, (max-width: 1099px) 60vw, ${wide ? "58vw" : "30vw"}`} />,
        )}
        {photos.length > 1 && (
          <>
            <button className="nx pv" aria-label={t("prevPhoto")} onClick={() => step(-1)}>
              <Icon name="left" flip />
            </button>
            <button className="nx" aria-label={t("nextPhoto")} onClick={() => step(1)}>
              <Icon name="right" flip />
            </button>
            <span className="ct num">
              {at + 1} / {photos.length}
            </span>
          </>
        )}
        <button className="sv" aria-pressed={saved} aria-label={t("save", { name: space.name })} onClick={() => onSave(space.slug)}>
          <Icon name="heart" />
        </button>
      </div>
      <div className="in">
        <div className="nm">
          <h2 className="md">
            <Link href={`/spaces/${space.slug}`}>{space.name}</Link>
          </h2>
          {space.rating.count > 0 && (
            <span className="rate">
              <Icon name="star" />
              <b className="num">{space.rating.average.toFixed(1)}</b> <span className="num">({space.rating.count})</span>
            </span>
          )}
        </div>
        <p className="ad">{space.address}</p>
        <p className="w">{space.description}</p>
        <div>
          {hours.length ? (
            <>
              <div className="day" role="img" aria-label={t("busyToday")}>
                {hours.map((h) => (
                  <i key={h.hour} className={`b${level(h.busy)}`} />
                ))}
              </div>
              <div className="dl">
                <span className="num">{String(hours[0]!.hour).padStart(2, "0")}:00</span>
                <span>{t("busyToday")}</span>
                <span className="num">{String(hours.at(-1)!.hour + 1).padStart(2, "0")}:00</span>
              </div>
            </>
          ) : (
            <p className="dl">{t("closedToday")}</p>
          )}
        </div>
        <ul className="rt">
          {kinds.slice(0, 4).map((k) => (
            <li key={k}>
              <i style={{ background: `var(${KIND_INFO[k].fill})` }} />
              {tp(`kinds.${k}`)}
            </li>
          ))}
          {kinds.length > 4 && <li className="num">+{kinds.length - 4}</li>}
        </ul>
        <div className="bt">
          <span>
            {space.fromPriceCents != null && (
              <>
                {t("from")} <strong className="num">{money(space.fromPriceCents, space.currency, locale)}</strong> {t("anHour")}
              </>
            )}
          </span>
          <Link className="more" href={`/spaces/${space.slug}`}>
            {t("lookInside")}
            <Icon name="arrow" flip />
          </Link>
        </div>
      </div>
    </article>
  );
}
