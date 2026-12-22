"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { ROOM_KINDS } from "@/components/floor-plan/room-kinds";
import { Icon } from "@/components/ui/icon";
import { Photo } from "@/components/ui/photo";
import { ROOM_PHOTO } from "@/content/photos";
import { Link } from "@/i18n/navigation";

/** Every kind of room as a large list; the photo beside it follows the one you point at. */
export function RoomIndex() {
  const t = useTranslations("plan");
  const [on, setOn] = useState(0);
  // The other large photos are only fetched once someone reaches for the list.
  const [awake, setAwake] = useState(false);
  return (
    <div className="idx" onPointerEnter={() => setAwake(true)} onFocus={() => setAwake(true)}>
      <ul>
        {ROOM_KINDS.map((k, i) => (
          <li key={k}>
            <Link href={`/spaces?room=${k}`} className={i === on ? "on" : undefined} onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)}>
              <span className="th">
                <Photo src={ROOM_PHOTO[k]} sizes="6rem" />
              </span>
              {t(`kinds.${k}`)}
              <Icon name="arrow" flip />
            </Link>
          </li>
        ))}
      </ul>
      <div className="ph" aria-hidden="true">
        {ROOM_KINDS.map((k, i) => (awake || i === on) && <Photo key={k} src={ROOM_PHOTO[k]} className={i === on ? "on" : ""} sizes="50vw" />)}
      </div>
    </div>
  );
}
