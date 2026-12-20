"use client";

import { useLocale, useTranslations } from "next-intl";
import { useId, useLayoutEffect, useMemo, useRef } from "react";
import { renderPlan } from "./draw";
import { fullView, labelPlan, zoomPlan } from "./plan-dom";
import { ROOM_KINDS } from "./room-kinds";
import type { FixtureKind, PlanFloor, PlanText, PlanView, SeatState } from "./types";

const FIXTURES: FixtureKind[] = ["stairs", "lift", "wc", "bar", "kitchen", "door", "plant"];

type Props = {
  floor: PlanFloor;
  /** changes when another floor is shown, so the view resets instead of gliding */
  floorKey: string;
  view?: PlanView;
  /** glide the view onto this room; null shows the whole floor */
  zoomTo?: string | null;
  onRoom?: (roomId: string) => void;
  onSeat?: (roomId: string, seat: number, state: SeatState) => void;
  label: string;
  className?: string;
};

/** The 2D plan of one floor. Rooms and seats can be clicked, and the view can zoom onto a room. */
export function FloorPlan({ floor, floorKey, view = {}, zoomTo = null, onRoom, onSeat, label, className = "plan" }: Props) {
  const t = useTranslations("plan");
  const locale = useLocale();
  const rtl = locale === "ar";
  const uid = `p${useId().replace(/\W/g, "")}`;
  const svg = useRef<SVGSVGElement>(null);
  const shown = useRef<string | null>(null);

  const text = useMemo<PlanText>(
    () => ({
      kinds: Object.fromEntries(ROOM_KINDS.map((k) => [k, t(`kinds.${k}`)])) as PlanText["kinds"],
      fixtures: Object.fromEntries(FIXTURES.map((k) => [k, t(`fixtures.${k}`)])) as PlanText["fixtures"],
      taken: t("taken"),
    }),
    [t],
  );
  const html = renderPlan(floor, view, text, uid);

  // Names are measured after drawing, and again whenever the picture changes size.
  useLayoutEffect(() => {
    const el = svg.current;
    if (!el) return;
    const redraw = () => labelPlan(el, floor, Boolean(view.mini), rtl);
    redraw();
    const watch = new ResizeObserver(redraw);
    watch.observe(el);
    return () => watch.disconnect();
  }, [html, floor, view.mini, rtl]);

  // A new floor starts from the whole picture; the same floor glides.
  useLayoutEffect(() => {
    const el = svg.current;
    if (!el) return;
    const fresh = shown.current !== floorKey;
    shown.current = floorKey;
    if (fresh) el.setAttribute("viewBox", fullView(floor).join(" "));
    const room = zoomTo ? (floor.rooms.find((r) => r.id === zoomTo) ?? null) : null;
    zoomPlan(el, floor, room, rtl, fresh);
  }, [floorKey, floor, zoomTo, rtl]);

  const pick = (e: React.MouseEvent<SVGSVGElement> | React.KeyboardEvent<SVGSVGElement>) => {
    const target = e.target as Element;
    const room = target.closest<SVGGElement>(".rm");
    if (!room?.dataset.r) return;
    const seat = target.closest<SVGGElement>(".st");
    if (seat && onSeat && "button" in e) {
      onSeat(room.dataset.r, Number(seat.dataset.s), (["free", "taken", "mine"] as const).find((s) => seat.classList.contains(s)) ?? "free");
      return;
    }
    onRoom?.(room.dataset.r);
  };

  return (
    <svg
      ref={svg}
      className={className}
      role="group"
      aria-label={label}
      onClick={view.mini ? undefined : pick}
      onKeyDown={(e) => {
        if (view.mini || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault();
        const room = (e.target as Element).closest<SVGGElement>(".rm");
        if (room?.dataset.r) onRoom?.(room.dataset.r);
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
