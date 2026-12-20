"use client";

import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { FloorPlan } from "@/components/floor-plan/floor-plan";
import { KIND_INFO, ROOM_KINDS, type BookingStyle, type RoomKind } from "@/components/floor-plan/room-kinds";
import { U } from "@/components/floor-plan/layout";
import type { PlanFloor, PlanRoom } from "@/components/floor-plan/types";

type EditRoom = PlanRoom & { unit?: BookingStyle; price?: number };
type EditFloor = Omit<PlanFloor, "rooms"> & { name: string; rooms: EditRoom[] };

const snap = (v: number) => Math.round(v * 4) / 4;
const STAIRS = { kind: "stairs" as const, x: 13, y: 7.5, w: 3, h: 2.5 };

/** How many people fit in a room of this size. */
function most(r: EditRoom) {
  if (KIND_INFO[r.kind].fixed) return 1;
  const perPerson: Partial<Record<RoomKind, number>> = { open: 2, lounge: 1.7, plounge: 2.4, meeting: 1.9, workshop: 2, event: 1 };
  return Math.max(2, Math.floor((r.w * r.h) / (perPerson[r.kind] ?? 2)));
}

/** True when the room overlaps another room, or leaves the floor. */
function clash(floor: EditFloor, r: EditRoom) {
  if (r.x < 0 || r.y < 0 || r.x + r.w > floor.w || r.y + r.h > floor.h) return true;
  const hit = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  return floor.rooms.some((o) => o.id !== r.id && hit(o, r)) || floor.fixtures.some((f) => hit(f, r));
}

const start = (): EditFloor[] => [
  {
    name: "",
    w: 16,
    h: 10,
    fixtures: [STAIRS],
    rooms: [
      { id: "a", kind: "open", x: 5.5, y: 0, w: 10.5, h: 5.5, cap: 12, name: "" },
      { id: "b", kind: "lounge", x: 0, y: 0, w: 5.5, h: 5.5, cap: 8, name: "" },
      { id: "c", kind: "pod", x: 0, y: 7.25, w: 2, h: 2.75, cap: 1, name: "" },
      { id: "d", kind: "pod", x: 2, y: 7.25, w: 2, h: 2.75, cap: 1, name: "" },
    ],
  },
  { name: "", w: 16, h: 10, fixtures: [STAIRS], rooms: [{ id: "e", kind: "meeting", x: 0, y: 0, w: 5.5, h: 4.5, cap: 8, name: "" }, { id: "f", kind: "plounge", x: 5.5, y: 0, w: 7, h: 4.5, cap: 8, name: "" }] },
];

/** The owner's drawing board: floors, rooms to drag and resize, and a panel for the one that is selected. Nothing is saved here; it is a try-out. */
export function PlanEditor() {
  const t = useTranslations("owners.editor");
  const tp = useTranslations("plan");
  const [floors, setFloors] = useState<EditFloor[]>(start);
  const [ix, setIx] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const uid = useRef(1);
  const box = useRef<HTMLDivElement>(null);
  const floor = floors[ix]!;
  const room = floor.rooms.find((r) => r.id === sel) ?? null;
  const floorName = (i: number) => floors[i]!.name || (i === 0 ? t("ground") : t("floorN", { n: i }));

  const patch = (fn: (f: EditFloor) => EditFloor) => setFloors((all) => all.map((f, i) => (i === ix ? fn(f) : f)));
  const patchRoom = (id: string, set: Partial<EditRoom>) => patch((f) => ({ ...f, rooms: f.rooms.map((r) => (r.id === id ? { ...r, ...set } : r)) }));
  const bad = useMemo(() => new Set(floor.rooms.filter((r) => clash(floor, r)).map((r) => r.id)), [floor]);

  const add = (kind: RoomKind) => {
    const k = KIND_INFO[kind];
    for (const s of [1, 0.85, 0.7]) {
      const w = Math.max(k.min[0], snap(k.size[0] * s));
      const h = Math.max(k.min[1], snap(k.size[1] * s));
      for (let y = 0; y + h <= floor.h; y += 0.25)
        for (let x = 0; x + w <= floor.w; x += 0.25) {
          const r: EditRoom = { id: `n${uid.current}`, kind, x, y, w, h, cap: k.cap, name: "" };
          if (clash(floor, r)) continue;
          uid.current++;
          r.cap = Math.min(k.cap, most(r));
          patch((f) => ({ ...f, rooms: [...f.rooms, r] }));
          setSel(r.id);
          setNote("");
          return;
        }
    }
    setNote(t("noSpace"));
  };

  const remove = () => {
    patch((f) => ({ ...f, rooms: f.rooms.filter((r) => r.id !== sel) }));
    setSel(null);
  };

  // Drag a room, or its corner. The room goes back if it would land on another one.
  const grab = (e: React.PointerEvent) => {
    const target = e.target as Element;
    const g = target.closest<SVGGElement>(".rm");
    const svg = box.current?.querySelector("svg");
    if (!g?.dataset.r || !svg) return;
    const id = g.dataset.r;
    const r = floor.rooms.find((x) => x.id === id);
    if (!r) return;
    const resize = Boolean(target.closest(".hn"));
    const first = sel !== id;
    setSel(id);
    setNote("");
    if (first && e.pointerType === "touch") return;
    e.preventDefault();
    const o = { ...r };
    const scale = svg.viewBox.baseVal.width / svg.clientWidth / U;
    const sx = e.clientX;
    const sy = e.clientY;
    const min = KIND_INFO[r.kind].min;
    let now = o;
    const move = (q: PointerEvent) => {
      const dx = (q.clientX - sx) * scale;
      const dy = (q.clientY - sy) * scale;
      now = resize
        ? { ...o, w: Math.min(floor.w - o.x, Math.max(min[0], snap(o.w + dx))), h: Math.min(floor.h - o.y, Math.max(min[1], snap(o.h + dy))) }
        : { ...o, x: Math.min(floor.w - o.w, Math.max(0, snap(o.x + dx))), y: Math.min(floor.h - o.h, Math.max(0, snap(o.y + dy))) };
      if (resize) now.cap = Math.min(o.cap, most(now));
      patchRoom(id, now);
    };
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      if (clash(floor, now)) {
        patchRoom(id, o);
        setNote(t("wentBack"));
      }
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  };

  const key = (e: React.KeyboardEvent) => {
    if (!room) return;
    if (e.key === "Delete") return remove();
    const d = ({ ArrowLeft: [-0.25, 0], ArrowRight: [0.25, 0], ArrowUp: [0, -0.25], ArrowDown: [0, 0.25] } as Record<string, [number, number]>)[e.key];
    if (!d) return;
    e.preventDefault();
    const next = e.shiftKey ? { ...room, w: room.w + d[0], h: room.h + d[1] } : { ...room, x: room.x + d[0], y: room.y + d[1] };
    const min = KIND_INFO[room.kind].min;
    if (clash(floor, next) || next.w < min[0] || next.h < min[1]) return;
    patchRoom(room.id, { ...next, cap: Math.min(room.cap, most(next)) });
  };

  const addFloor = () => {
    setFloors((all) => [...all, { name: "", w: 16, h: 10, fixtures: [STAIRS], rooms: [] }]);
    setIx(floors.length);
    setSel(null);
  };
  const dropFloor = () => {
    setFloors((all) => all.filter((_, i) => i !== ix));
    setIx(Math.max(0, ix - 1));
    setSel(null);
  };

  const total = floors.flatMap((f) => f.rooms);
  const people = total.reduce((a, r) => a + r.cap, 0);
  const unit = room ? (room.unit ?? KIND_INFO[room.kind].unit) : "seat";

  return (
    <section className="stu">
      <div className="tb">
        <div className="chips">
          {floors.map((_, i) => (
            <button key={i} aria-pressed={i === ix} onClick={() => (setIx(i), setSel(null), setNote(""))}>
              {floorName(i)}
            </button>
          ))}
          {floors.length < 6 && <button onClick={addFloor}>+ {t("addFloor")}</button>}
          {floors.length > 1 && <button onClick={dropFloor}>{t("removeFloor")}</button>}
        </div>
        <div className="sum" aria-live="polite">
          <span><b>{floors.length}</b>{t("floors")}</span>
          <span><b>{total.length}</b>{t("rooms")}</span>
          <span><b>{people}</b>{t("people")}</span>
        </div>
      </div>

      <div className="cnv" ref={box} onPointerDown={grab} onKeyDown={key}>
        <FloorPlan floor={floor} floorKey={`${ix}-${floors.length}`} label={t("planLabel")} view={{ edit: true, selected: sel, bad }} />
      </div>

      <div className="box">
        {!room ? (
          <>
            <h2>{t("addRoom")}</h2>
            <div className="addg">
              {ROOM_KINDS.map((k) => (
                <button key={k} className={KIND_INFO[k].dark ? "dk" : ""} style={{ background: `var(${KIND_INFO[k].fill})` }} onClick={() => add(k)}>
                  {tp(`kinds.${k}`)}
                </button>
              ))}
            </div>
            <p className="msg" role="status">{note || t("orTap")}</p>
          </>
        ) : (
          <>
            <h2>{tp(`kinds.${room.kind}`)}</h2>
            <label>
              {t("nameIt")}
              <input maxLength={24} value={room.name} placeholder={tp(`kinds.${room.kind}`)} onChange={(e) => patchRoom(room.id, { name: e.target.value })} />
            </label>
            {!KIND_INFO[room.kind].fixed && (
              <>
                <label>{t("howMany")}</label>
                <div className="rw">
                  <button aria-label={t("fewer")} onClick={() => patchRoom(room.id, { cap: Math.max(1, room.cap - 1) })}>−</button>
                  <b>{room.cap}</b>
                  <button
                    aria-label={t("more")}
                    onClick={() => {
                      setNote(room.cap >= most(room) ? t("full") : "");
                      patchRoom(room.id, { cap: Math.min(most(room), room.cap + 1) });
                    }}
                  >
                    +
                  </button>
                </div>
                <label>
                  {t("bookedBy")}
                  <select value={unit === "whole" ? "whole" : "seat"} onChange={(e) => patchRoom(room.id, { unit: e.target.value === "whole" ? "whole" : KIND_INFO[room.kind].unit === "whole" ? "seat" : KIND_INFO[room.kind].unit })}>
                    <option value="seat">{t("bySeat")}</option>
                    <option value="whole">{t("byRoom")}</option>
                  </select>
                </label>
              </>
            )}
            <label>
              {t("price")}
              <input type="number" min={0} inputMode="decimal" value={room.price ?? KIND_INFO[room.kind].price} onChange={(e) => patchRoom(room.id, { price: Number(e.target.value) })} />
            </label>
            <p className="msg" role="status">{note || t("size", { w: room.w, h: room.h })}</p>
            <div className="tb" style={{ marginTop: ".8rem" }}>
              <button className="btn" onClick={() => (setSel(null), setNote(""))}>{t("done")}</button>
              <button className="btn soft" onClick={remove}>{t("remove")}</button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
