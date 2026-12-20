import { esc } from "./draw";
import { U } from "./layout";
import type { PlanFloor, PlanRoom } from "./types";

/**
 * Room names stay readable at any size. A name that does not fit shows the room's number instead.
 * The count (for example "6 free") sits next to the name when there is space.
 */
export function labelPlan(svg: SVGSVGElement, floor: PlanFloor, mini: boolean, rtl: boolean) {
  if (mini) return;
  const vb = svg.viewBox.baseVal;
  const scale = svg.clientWidth / (vb.width || 1);
  if (!scale) return;
  const fs = Math.max(13 / scale, 14);

  svg.querySelectorAll<SVGGElement>(".lb").forEach((g) => {
    const room = floor.rooms[Number(g.dataset.n) - 1];
    if (!room) return;
    const name = g.dataset.t ?? "";
    const count = g.dataset.c ?? "";
    const arabic = /[\u0600-\u06ff]/.test(name);
    const nameW = name.length * fs * (arabic ? 0.52 : 0.57) + fs * 1.1;
    const countW = count ? count.length * fs * 0.62 + fs * 0.9 : 0;
    const roomW = room.w * U - 14;
    const h = fs * 1.65;
    const y = 7;
    const at = (w: number, offset = 0) => (rtl ? room.w * U - 7 - w - offset : 7 + offset);

    if (nameW > roomW) {
      const cx = rtl ? room.w * U - fs - 5 : fs + 5;
      g.innerHTML = `<circle cx="${cx}" cy="${fs + 5}" r="${fs * 0.85}"/><text class="no" x="${cx}" y="${fs * 1.36 + 5}" font-size="${fs}">${g.dataset.n}</text>`;
      return;
    }
    let html = `<rect class="lp" x="${at(nameW)}" y="${y}" width="${nameW}" height="${h}" rx="${h / 2}"/><text x="${at(nameW) + nameW / 2}" y="${y + h * 0.7}" font-size="${fs}">${esc(name)}</text>`;
    if (count && nameW + countW + 4 < roomW) {
      const x = at(countW, nameW + 4);
      html += `<rect class="lc" x="${x}" y="${y}" width="${countW}" height="${h}" rx="${h / 2}"/><text class="cn" x="${x + countW / 2}" y="${y + h * 0.7}" font-size="${fs}">${esc(count)}</text>`;
    }
    g.innerHTML = html;
  });

  svg.querySelectorAll<SVGTextElement>(".fxt").forEach((t) => {
    const box = (t.parentNode?.firstChild as SVGRectElement | null)?.width.baseVal.value ?? 0;
    const f = Math.max(11 / scale, 11);
    t.style.fontSize = `${f}px`;
    t.style.display = (t.textContent?.length ?? 0) * f * 0.56 < box ? "" : "none";
  });
}

/** The viewBox that shows the whole floor. */
export const fullView = (floor: PlanFloor): [number, number, number, number] => [-12, -12, floor.w * U + 24, floor.h * U + 24];

let running = 0;

/** Glide the view onto one room, or back out to the whole floor. */
export function zoomPlan(svg: SVGSVGElement, floor: PlanFloor, room: PlanRoom | null, rtl: boolean, instant = false) {
  const a = svg.viewBox.baseVal;
  const [, , W, H] = fullView(floor);
  let to = fullView(floor);
  if (room) {
    const pad = 34;
    const k = Math.max((room.w * U + 2 * pad) / W, (room.h * U + 2 * pad) / H);
    const w = W * k;
    const h = H * k;
    to = [(room.x + room.w / 2) * U - w / 2, (room.y + room.h / 2) * U - h / 2, w, h];
  }
  const from = [a.x, a.y, a.width, a.height];
  const id = ++running;
  const set = (k: number) => {
    const e = 1 - Math.pow(1 - k, 4);
    svg.setAttribute("viewBox", from.map((v, i) => v + (to[i]! - v) * e).join(" "));
    labelPlan(svg, floor, false, rtl);
  };
  if (instant || matchMedia("(prefers-reduced-motion: reduce)").matches) return set(1);
  const t0 = performance.now();
  const frame = (now: number) => {
    if (id !== running) return;
    const k = Math.min(1, (now - t0) / 520);
    set(Math.max(0, k));
    if (k < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
