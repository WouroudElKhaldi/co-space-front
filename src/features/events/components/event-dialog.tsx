"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { Photo } from "@/components/ui/photo";
import { ROOM_PHOTO } from "@/content/photos";
import { bodyOf, cityOf, dayTitle, timeOf, titleOf } from "./format";
import { RsvpButton, SeatsLine } from "./rsvp-button";
import type { EventItem } from "./types";

type Props = { event: EventItem | null; busy: boolean; problem: string | null; onToggle: (e: EventItem, going: boolean) => void; onClose: () => void };

/** The whole event in a dialog: the plan of the evening, who hosts, and the button to take a place. */
export function EventDialog({ event, busy, problem, onToggle, onClose }: Props) {
  const t = useTranslations("events");
  const locale = useLocale();
  const box = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = box.current;
    if (!d) return;
    if (event && !d.open) d.showModal();
    if (!event && d.open) d.close();
  }, [event]);

  return (
    <dialog ref={box} className="evd" aria-label={event ? titleOf(event, locale) : undefined} onClose={onClose} onClick={(e) => e.target === box.current && box.current.close()}>
      {event && (
        <div className="evg">
          <div className="ph" style={{ position: "relative" }}>
            <Photo src={event.coverUrl ?? ROOM_PHOTO.event} sizes="(max-width: 720px) 94vw, 34rem" />
          </div>
          <div className="in">
            <button className="xx" aria-label={t("close")} onClick={() => box.current?.close()}>
              ×
            </button>
            {event.kind && <span className="kd">{t(`kinds.${event.kind}`)}</span>}
            <h2 className="md">{titleOf(event, locale)}</h2>
            <p className="lead">{bodyOf(event, locale)}</p>
            <p>
              <b>
                {dayTitle(event.day ?? event.startsAt.slice(0, 10), locale)}, <span className="num">{timeOf(event.startsAt, locale)} – {timeOf(event.endsAt, locale)}</span>
              </b>
              <br />
              {event.spaceName}, {cityOf(event, locale)}
            </p>
            {event.schedule && event.schedule.length > 0 && (
              <ol className="pl">
                {event.schedule.map((s) => (
                  <li key={s.time + s.textEn}>
                    <b className="num">{s.time}</b>
                    {locale === "ar" ? s.textAr : s.textEn}
                  </li>
                ))}
              </ol>
            )}
            {event.hostName && <p className="ho">{t("with", { name: event.hostName })}</p>}
            <div className="ft">
              <SeatsLine event={event} />
              <RsvpButton event={event} busy={busy} onToggle={onToggle} />
            </div>
            <p role="status" style={{ minHeight: "1.4em" }}>
              {problem === "full" ? t("errors.full") : problem ? t("errors.failed") : ""}
            </p>
          </div>
        </div>
      )}
    </dialog>
  );
}
