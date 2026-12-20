"use client";

import { useTranslations } from "next-intl";
import type { EventItem } from "./types";

type Props = { event: EventItem; busy: boolean; onToggle: (e: EventItem, going: boolean) => void; className?: string };

export function RsvpButton({ event, busy, onToggle, className = "" }: Props) {
  const t = useTranslations("events");
  const going = event.myRsvp === "going";
  const full = !going && event.seatsLeft === 0;
  return (
    <button className={`btn rs ${className} ${going ? "yes" : ""}`} aria-pressed={going} disabled={busy || event.cancelled || full} onClick={() => onToggle(event, going)}>
      {going ? t("going") : full ? t("full") : t("save")}
    </button>
  );
}

export function SeatsLine({ event }: { event: EventItem }) {
  const t = useTranslations("events");
  const taken = Math.min(100, Math.round((event.seatsTaken / Math.max(1, event.capacity)) * 100));
  return (
    <span>
      <span className="seats" aria-hidden="true">
        <i style={{ width: `${taken}%` }} />
      </span>
      {event.myRsvp === "going" ? t("seeYou") : event.seatsLeft === 0 ? t("full") : t("left", { count: event.seatsLeft })}
    </span>
  );
}
