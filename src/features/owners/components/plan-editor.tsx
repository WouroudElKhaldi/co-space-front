"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { FloorPlan } from "@/components/floor-plan/floor-plan";
import { toPlanFloor } from "@/components/floor-plan/from-space";
import { DB_ROOM_TYPE, KIND_INFO, ROOM_KINDS, kindFromDb, type BookingStyle, type RoomKind } from "@/components/floor-plan/room-kinds";
import { U } from "@/components/floor-plan/layout";
import type { PlanFloor, PlanRoom } from "@/components/floor-plan/types";

/** A room as the studio API sends and takes it. */
type ApiRoom = {
  id?: string;
  type: string;
  nameEn: string;
  nameAr: string | null;
  x: number | string;
  y: number | string;
  width: number | string;
  depth: number | string;
  capacity: number;
  bookingUnit: "seat" | "whole";
  bookingMode?: string | null;
  active: boolean;
  amenities: string[];
  rates: { unit: "hour" | "day" | "month"; priceCents: number }[];
};
type ApiFloor = { id: string; nameEn: string; nameAr: string | null; level: number; sortOrder: number; version: number; widthM: number | string; depthM: number | string; fixtures: unknown[]; rooms: ApiRoom[] };

type EditRoom = PlanRoom & { unit?: BookingStyle; price?: number; raw?: ApiRoom };
/** The extra fields are only there when the floor comes from the studio: what the server needs back when saving. */
type EditFloor = Omit<PlanFloor, "rooms"> & { name: string; rooms: EditRoom[]; saved?: { id: string; version: number; level: number; sortOrder: number; nameAr: string | null; fixtures: unknown[]; hidden: ApiRoom[] } };

const n = Number;
function fromApi(f: ApiFloor): EditFloor {
  const plan = toPlanFloor(f as never, "en");
  return {
    name: f.nameEn,
    w: plan.w,
    h: plan.h,
    fixtures: plan.fixtures,
    rooms: f.rooms
      .filter((r) => r.active)
      .map((r) => ({
        id: r.id!,
        kind: kindFromDb(r.type),
        x: n(r.x),
        y: n(r.y),
        w: n(r.width),
        h: n(r.depth),
        cap: r.capacity,
        name: r.nameEn,
        unit: r.bookingUnit === "whole" ? ("whole" as const) : undefined,
        price: (r.rates.find((x) => x.unit === "hour")?.priceCents ?? KIND_INFO[kindFromDb(r.type)].price * 100) / 100,
        raw: r,
      })),
    saved: { id: f.id, version: f.version, level: f.level, sortOrder: f.sortOrder, nameAr: f.nameAr, fixtures: f.fixtures, hidden: f.rooms.filter((r) => !r.active) },
  };
}

/** The body the studio API takes when a floor is saved. */
function toBody(f: EditFloor, index: number, label: (k: RoomKind) => string, floorName: string) {
  const room = (r: EditRoom): ApiRoom => {
    const kind = r.kind;
    const unit = r.unit ?? KIND_INFO[kind].unit;
    const hour = Math.round((r.price ?? KIND_INFO[kind].price) * 100);
    const rates = [...(r.raw?.rates.filter((x) => x.unit !== "hour") ?? []), { unit: "hour" as const, priceCents: hour }];
    const name = r.name.trim() || label(kind);
    return {
      id: r.raw?.id,
      type: DB_ROOM_TYPE[kind],
      nameEn: name,
      nameAr: r.raw && r.raw.nameEn === name ? (r.raw.nameAr ?? name) : name,
      x: r.x,
      y: r.y,
      width: r.w,
      depth: r.h,
      capacity: r.cap,
      bookingUnit: unit === "whole" ? "whole" : "seat",
      bookingMode: r.raw?.bookingMode ?? undefined,
      active: true,
      amenities: r.raw?.amenities ?? [],
      rates,
    };
  };
  const old = f.saved;
  return {
    version: old?.version,
    nameEn: floorName,
    nameAr: old?.nameAr || floorName,
    level: old?.level ?? index,
    sortOrder: old?.sortOrder ?? index,
    widthM: f.w,
    depthM: f.h,
    fixtures: old?.fixtures ?? [{ kind: "stairs", x: 13, y: 7.5, width: 3, depth: 2.5, rotation: 0 }],
    rooms: [...f.rooms.map(room), ...(old?.hidden ?? [])],
  };
}

const EMPTY_FLOOR: EditFloor = { name: "", w: 16, h: 10, fixtures: [], rooms: [] };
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
export function PlanEditor({ studio }: { studio?: { slug: string } }) {
  const t = useTranslations("owners.editor");
  const tp = useTranslations("plan");
  const [floors, setFloors] = useState<EditFloor[]>(studio ? [] : start);
  const [loaded, setLoaded] = useState(!studio);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveNote, setSaveNote] = useState("");
  const slug = studio?.slug;

  const reload = (then?: () => void) =>
    fetch(`/api/v1/studio/spaces/${slug}/floors`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { items: ApiFloor[] }) => {
        setFloors(d.items.length ? d.items.map(fromApi) : [{ name: "", w: 16, h: 10, fixtures: [], rooms: [] }]);
        setLoaded(true);
        then?.();
      })
      .catch(() => (setSaveState("error"), setSaveNote(t("loadFailed")), setLoaded(true)));
  useEffect(() => {
    if (slug) void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);
  const [ix, setIx] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const uid = useRef(1);
  const box = useRef<HTMLDivElement>(null);
  const floor = floors[ix] ?? EMPTY_FLOOR;
  const room = floor.rooms.find((r) => r.id === sel) ?? null;
  // The guided tour asks for a room to be opened, so its controls can be shown.
  const firstRoom = floor.rooms[0]?.id;
  useEffect(() => {
    const open = () => firstRoom && setSel((s) => s ?? firstRoom);
    addEventListener("tour:select-room", open);
    return () => removeEventListener("tour:select-room", open);
  }, [firstRoom]);
  const floorName = (i: number) => floors[i]?.name || (i === 0 ? t("ground") : t("floorN", { n: i }));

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

  // Turn a room a quarter turn around its middle. It stays on the floor, and goes back if it would land on another room.
  const rotate = () => {
    if (!room) return;
    const cx = room.x + room.w / 2;
    const cy = room.y + room.h / 2;
    const w = room.h;
    const h = room.w;
    const x = Math.min(floor.w - w, Math.max(0, snap(cx - w / 2)));
    const y = Math.min(floor.h - h, Math.max(0, snap(cy - h / 2)));
    const next = { ...room, x, y, w, h };
    if (clash(floor, next)) return setNote(t("noRoomToRotate"));
    setNote("");
    patchRoom(room.id, { ...next, cap: Math.min(room.cap, most(next)) });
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
    if (e.key === "r" || e.key === "R") return rotate();
    const d = ({ ArrowLeft: [-0.25, 0], ArrowRight: [0.25, 0], ArrowUp: [0, -0.25], ArrowDown: [0, 0.25] } as Record<string, [number, number]>)[e.key];
    if (!d) return;
    e.preventDefault();
    const next = e.shiftKey ? { ...room, w: room.w + d[0], h: room.h + d[1] } : { ...room, x: room.x + d[0], y: room.y + d[1] };
    const min = KIND_INFO[room.kind].min;
    if (clash(floor, next) || next.w < min[0] || next.h < min[1]) return;
    patchRoom(room.id, { ...next, cap: Math.min(room.cap, most(next)) });
  };

  const addFloor = () => {
    setFloors((all) => [...all, { name: studio ? t("floorN", { n: all.length }) : "", w: 16, h: 10, fixtures: studio ? [] : [STAIRS], rooms: [] }]);
    setIx(floors.length);
    setSel(null);
  };
  const dropFloor = async () => {
    if (floor.saved) {
      const res = await fetch(`/api/v1/studio/spaces/${slug}/floors/${floor.saved.id}`, { method: "DELETE" }).catch(() => null);
      if (!res?.ok) return (setSaveState("error"), setSaveNote(res?.status === 409 ? t("floorHasBookings") : t("saveFailed")));
    }
    setFloors((all) => all.filter((_, i) => i !== ix));
    setIx(Math.max(0, ix - 1));
    setSel(null);
  };

  const save = async () => {
    setSaveState("saving");
    setSaveNote("");
    const body = toBody(floor, ix, (k) => tp(`kinds.${k}`), floorName(ix));
    const url = `/api/v1/studio/spaces/${slug}/floors${floor.saved ? `/${floor.saved.id}` : ""}`;
    const res = await fetch(url, { method: floor.saved ? "PUT" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (res?.ok) {
      setSel(null);
      return void reload(() => (setSaveState("saved"), setSaveNote(t("saved"))));
    }
    const err = (await res?.json().catch(() => null)) as { error?: { message?: string; details?: { problems?: unknown[] } } } | null;
    setSaveState("error");
    setSaveNote(res?.status === 409 ? t("stale") : res?.status === 400 && err?.error?.details?.problems ? t("problems") : (err?.error?.message ?? t("saveFailed")));
  };

  const total = floors.flatMap((f) => f.rooms);
  const people = total.reduce((a, r) => a + r.cap, 0);
  const unit = room ? (room.unit ?? KIND_INFO[room.kind].unit) : "seat";

  if (!loaded) return <p className="note">{t("loading")}</p>;
  return (
    <section className="stu">
      <div className="tb">
        <div className="chips" data-tour="plan-floors">
          {floors.map((_, i) => (
            <button key={i} aria-pressed={i === ix} onClick={() => (setIx(i), setSel(null), setNote(""))}>
              {floorName(i)}
            </button>
          ))}
          {floors.length < 6 && <button data-tour="plan-add-floor" onClick={addFloor}>+ {t("addFloor")}</button>}
          {floors.length > 1 && <button data-tour="plan-remove-floor" onClick={() => void dropFloor()}>{t("removeFloor")}</button>}
        </div>
        <div className="sum" aria-live="polite">
          <span><b>{floors.length}</b>{t("floors")}</span>
          <span><b>{total.length}</b>{t("rooms")}</span>
          <span><b>{people}</b>{t("people")}</span>
        </div>
      </div>

      {studio && (
        <div className="savebar" data-tour="plan-save">
          <button className="btn" disabled={saveState === "saving" || !loaded} onClick={() => void save()}>{saveState === "saving" ? t("saving") : t("save")}</button>
          <span className={saveState === "error" ? "note bad" : "note"} role="status">{saveNote || t("saveHint")}</span>
        </div>
      )}

      <div className="cnv" data-tour="plan-canvas" ref={box} onPointerDown={grab} onKeyDown={key}>
        <FloorPlan floor={floor} floorKey={`${ix}-${floors.length}`} label={t("planLabel")} view={{ edit: true, selected: sel, bad }} />
      </div>

      <div className="box">
        {!room ? (
          <>
            <h2>{t("addRoom")}</h2>
            <div className="addg" data-tour="plan-add-room">
              {ROOM_KINDS.map((k) => (
                <button key={k} className={KIND_INFO[k].dark ? "dk" : ""} style={{ "--k": `var(${KIND_INFO[k].fill})` } as React.CSSProperties} onClick={() => add(k)}>
                  {tp(`kinds.${k}`)}
                </button>
              ))}
            </div>
            <p className="msg" role="status">{note || t("orTap")}</p>
          </>
        ) : (
          <>
            <h2>{tp(`kinds.${room.kind}`)}</h2>
            <label data-tour="plan-room-name">
              {t("nameIt")}
              <input maxLength={24} value={room.name} placeholder={tp(`kinds.${room.kind}`)} onChange={(e) => patchRoom(room.id, { name: e.target.value })} />
            </label>
            {!KIND_INFO[room.kind].fixed && (
              <>
                <label>{t("howMany")}</label>
                <div className="rw" data-tour="plan-room-people">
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
                <label data-tour="plan-booking-unit">
                  {t("bookedBy")}
                  <select value={unit === "whole" ? "whole" : "seat"} onChange={(e) => patchRoom(room.id, { unit: e.target.value === "whole" ? "whole" : KIND_INFO[room.kind].unit === "whole" ? "seat" : KIND_INFO[room.kind].unit })}>
                    <option value="seat">{t("bySeat")}</option>
                    <option value="whole">{t("byRoom")}</option>
                  </select>
                </label>
              </>
            )}
            <label data-tour="plan-price">
              {t("price")}
              <input type="number" min={0} inputMode="decimal" value={room.price ?? KIND_INFO[room.kind].price} onChange={(e) => patchRoom(room.id, { price: Number(e.target.value) })} />
            </label>
            <p className="msg" role="status" data-tour="plan-size">{note || t("size", { w: room.w, h: room.h })}</p>
            <div className="tb" style={{ marginTop: ".8rem" }}>
              <button className="btn" onClick={() => (setSel(null), setNote(""))}>{t("done")}</button>
              <button className="btn soft" onClick={rotate} data-tour="plan-rotate">{t("rotate")}</button>
              <button className="btn soft" onClick={remove}>{t("remove")}</button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
