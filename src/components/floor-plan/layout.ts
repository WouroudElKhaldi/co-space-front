import type { PlanRoom } from "./types";

/** Pixels per metre in the drawing. */
export const U = 40;
/** Metres to pixels, rounded so the markup stays short. */
export const px = (metres: number) => Math.round(metres * U * 10) / 10;

const rect = (x: number, y: number, w: number, h: number, cls: string, r = 0.08) =>
  `<rect x="${px(x)}" y="${px(y)}" width="${px(w)}" height="${px(h)}" rx="${px(r)}" class="${cls}"/>`;
const dot = (x: number, y: number, r: number, cls: string) => `<circle cx="${px(x)}" cy="${px(y)}" r="${px(r)}" class="${cls}"/>`;

export const leaf = (x: number, y: number, s = 0.34) =>
  `<g class="lf" transform="translate(${px(x)} ${px(y)})">${[0, 45, 90, 135, 180, 225, 270, 315]
    .map((a) => `<ellipse rx="${px(s * 0.2)}" ry="${px(s * 0.46)}" cy="${px(-s * 0.48)}" transform="rotate(${a})"/>`)
    .join("")}<circle class="pt" r="${px(s * 0.2)}"/></g>`;

/** One seat, in the room's own metres. `a` turns it, `soft` makes it an armchair. */
export type SeatPoint = { x: number; y: number; s: number; soft?: boolean; a?: number };

/** The tables, sofas and chairs that go inside a room, and where each bookable seat sits. */
export function layoutRoom(room: Pick<PlanRoom, "w" | "h" | "cap" | "kind">): { furniture: string; seats: SeatPoint[] } {
  const { w, h, cap, kind } = room;
  const top = h > 3.4 ? 0.95 : 0.7;
  const seats: SeatPoint[] = [];
  let f = "";

  if (kind === "open" || kind === "workshop") {
    const t = kind === "workshop" ? top + 0.35 : top;
    const aw = w - 0.5;
    const ah = h - t - 0.2;
    let cols = 1;
    let best = 0;
    for (let c = 1; c <= cap; c++) {
      const s = Math.min(aw / c / 1.55, ah / Math.ceil(cap / c) / 1.45, 1);
      if (s > best + 1e-6) {
        best = s;
        cols = c;
      }
    }
    const rows = Math.ceil(cap / cols);
    const cw = aw / cols;
    const rh = ah / rows;
    const s = best;
    if (kind === "workshop") f += rect(w * 0.2, top - 0.05, w * 0.6, 0.13, "bd", 0.04);
    for (let i = 0; i < cap; i++) {
      const c = i % cols;
      const q = Math.floor(i / cols);
      const x = 0.25 + cw * (c + 0.5);
      const y = t + rh * (q + 0.5) - 0.22 * s;
      f += rect(x - 0.62 * s, y - 0.28 * s, 1.24 * s, 0.56 * s, "wd");
      f += i % 3 === 0 ? dot(x + 0.44 * s, y - 0.1 * s, 0.08 * s, "cup") : rect(x - 0.19 * s, y - 0.2 * s, 0.38 * s, 0.09 * s, "scr", 0.03) + rect(x - 0.17 * s, y - 0.06 * s, 0.34 * s, 0.15 * s, "key", 0.03);
      seats.push({ x, y: y + 0.6 * s, s });
    }
  } else if (kind === "lounge" || kind === "plounge") {
    const per = kind === "lounge" ? 4 : Math.min(4, cap);
    const groups = Math.ceil(cap / per);
    const aw = w - 0.4;
    const ah = h - top - 0.1;
    let cols = 1;
    let best = 0;
    for (let c = 1; c <= groups; c++) {
      const s = Math.min(aw / c, ah / Math.ceil(groups / c));
      if (s > best + 1e-6) {
        best = s;
        cols = c;
      }
    }
    const rows = Math.ceil(groups / cols);
    const s = Math.min(best / 2.35, 1.15);
    for (let g = 0, left = cap; g < groups; g++) {
      const x = 0.2 + (aw / cols) * ((g % cols) + 0.5);
      const y = top + (ah / rows) * (Math.floor(g / cols) + 0.5);
      const m = Math.min(per, left);
      left -= m;
      f += kind === "plounge" ? rect(x - 0.95 * s, y - 0.95 * s, 1.9 * s, 1.9 * s, "rug", 0.2) : dot(x, y, 0.92 * s, "rug");
      f += kind === "plounge" ? rect(x - 0.3 * s, y - 0.3 * s, 0.6 * s, 0.6 * s, "wd", 0.1) : dot(x, y, 0.3 * s, "wd");
      f += dot(x + 0.08 * s, y - 0.06 * s, 0.08 * s, "cup");
      for (let i = 0; i < m; i++) {
        const a = (i / m) * Math.PI * 2 + Math.PI / 4;
        seats.push({ x: x + Math.cos(a) * 0.86 * s, y: y + Math.sin(a) * 0.86 * s, s: s * 1.12, soft: true, a: (a * 180) / Math.PI - 90 });
      }
    }
    if (w > 4) f += leaf(w - 0.4, top - 0.35);
  } else if (kind === "meeting") {
    const cy = top + (h - top - 0.1) / 2;
    const tw = Math.min(w - 1.9, 0.75 * Math.ceil(cap / 2) + 0.2);
    const th = Math.min(1.15, h - top - 1.6);
    const side = Math.ceil((cap - (cap > 5 ? 2 : 0)) / 2);
    f += rect((w - tw) / 2, cy - th / 2, tw, th, "wd", 0.3) + rect(w * 0.3, 0.1, w * 0.4, 0.09, "bd", 0.03);
    for (let i = 0; i < cap; i++) {
      if (cap > 5 && i >= cap - 2) {
        seats.push({ x: w / 2 + (i === cap - 1 ? 1 : -1) * (tw / 2 + 0.38), y: cy, s: 0.95, a: i === cap - 1 ? -90 : 90 });
      } else {
        const b = i % 2;
        const n = Math.floor(i / 2);
        seats.push({ x: (w - tw) / 2 + (tw * (n + 0.5)) / side, y: cy + (b ? 1 : -1) * (th / 2 + 0.4), s: 0.95, a: b ? 0 : 180 });
      }
    }
  } else if (kind === "event") {
    f += rect(w * 0.22, top, w * 0.56, 0.75, "stg", 0.1) + rect(w * 0.32, top - 0.1, w * 0.36, 0.1, "bd", 0.03);
    const aw = w - 0.9;
    const t = top + 1.15;
    const ah = h - t - 0.3;
    const c0 = Math.min(0.78, Math.sqrt((aw * ah) / Math.max(cap, 1)) * 0.98);
    const cols = Math.max(1, Math.floor(aw / c0));
    const rows = Math.ceil(cap / cols);
    const cy = Math.min(c0 * 1.6, ah / Math.max(rows, 1));
    for (let i = 0; i < cap; i++) {
      const c = i % cols;
      seats.push({ x: w / 2 + (c - (cols - 1) / 2) * c0 * 0.94 + (c >= cols / 2 ? 0.14 : -0.14), y: t + cy * (Math.floor(i / cols) + 0.5), s: (c0 / 0.78) * 0.86 });
    }
  } else {
    const dw = Math.min(w - 0.5, 1.4);
    f += rect((w - dw) / 2, top, dw, 0.5, "wd") + rect(w / 2 - 0.22, top + 0.05, 0.44, 0.09, "scr", 0.03) + rect(w / 2 - 0.19, top + 0.22, 0.38, 0.16, "key", 0.03);
    seats.push({ x: w / 2, y: top + 0.86, s: 1 });
    if (kind === "solo" && h > 3) f += leaf(w - 0.45, h - 0.45, 0.4);
  }
  return { furniture: f, seats };
}

export { rect, dot };
