import { dot, layoutRoom, leaf, px, rect, U, type SeatPoint } from "./layout";
import { KIND_INFO, type RoomKind } from "./room-kinds";
import type { PlanFixture, PlanFloor, PlanRoom, PlanText, PlanView, SeatState } from "./types";

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Which floor pattern each kind of room gets: planks or tiles. */
const FLOOR: Record<RoomKind, "pl" | "ti"> = { open: "pl", workshop: "pl", meeting: "pl", lounge: "ti", event: "pl", plounge: "ti", pod: "ti", solo: "pl" };

function seatMarkup(p: SeatPoint, state: SeatState, i: number) {
  const body = p.soft
    ? '<rect class="bk" x="-13" y="-10" width="26" height="23" rx="8"/><rect class="se" x="-8.5" y="-10" width="17" height="18" rx="5"/>'
    : '<rect class="bk" x="-10" y="7" width="20" height="6.5" rx="3.2"/><rect class="se" x="-9.5" y="-9.5" width="19" height="18" rx="5.5"/>';
  const person =
    state === "taken"
      ? `<g class="p${(i * 7 + Math.round(p.x * 3)) % 5}"><path d="M-8-3v-7M8-3v-7" class="ar"/><rect x="-11.5" y="-5.5" width="23" height="12" rx="6" class="bo"/><circle r="6.4" class="hd"/></g>`
      : state === "mine"
        ? `<path d="m-5 0 3.5 4L5-4" class="ck" transform="rotate(${-Math.round(p.a || 0)})"/>`
        : "";
  return `<g class="st ${state}" data-s="${i}" transform="translate(${px(p.x)} ${px(p.y)}) rotate(${Math.round(p.a || 0)}) scale(${(p.s || 1).toFixed(2)})"><rect class="hit" x="-15" y="-15" width="30" height="30"/>${body}${person}</g>`;
}

/** A way in. It sits on whichever outside wall it was placed on, with an arrow pointing inside. */
function doorMarkup(f: PlanFixture, floor: PlanFloor) {
  const horizontal = f.w >= f.h;
  if (horizontal) {
    const bottom = f.y + f.h / 2 > floor.h / 2;
    const wall = px(bottom ? f.y + f.h : f.y);
    const cx = px(f.x + f.w / 2);
    const from = bottom ? wall - 14 : wall + 14;
    const run = bottom ? -26 : 26;
    const head = bottom ? "m-9 9 9-9 9 9" : "m-9-9 9 9 9-9";
    return `<g class="way"><path d="M${px(f.x)} ${wall}h${px(f.w)}" class="gap"/><path d="M${cx} ${from}v${run}${head}" class="go"/></g>`;
  }
  const right = f.x + f.w / 2 > floor.w / 2;
  const wall = px(right ? f.x + f.w : f.x);
  const cy = px(f.y + f.h / 2);
  const from = right ? wall - 14 : wall + 14;
  const run = right ? -26 : 26;
  const head = right ? "m9-9-9 9 9 9" : "m-9-9 9 9-9 9";
  return `<g class="way"><path d="M${wall} ${px(f.y)}v${px(f.h)}" class="gap"/><path d="M${from} ${cy}h${run}${head}" class="go"/></g>`;
}

function fixtureMarkup(f: PlanFixture, floor: PlanFloor, text: PlanText) {
  if (f.kind === "plant") return leaf(f.x + f.w / 2, f.y + f.h / 2, f.w * 0.62);
  if (f.kind === "door") return doorMarkup(f, floor);
  const lines =
    f.kind === "stairs"
      ? Array.from({ length: Math.max(0, Math.floor(f.w / 0.3) - 1) }, (_, i) => `<path d="M${px((i + 1) * 0.3)} 0V${px(f.h)}"/>`).join("")
      : f.kind === "lift"
        ? `<path d="M0 0 ${px(f.w)} ${px(f.h)}M${px(f.w)} 0 0 ${px(f.h)}"/>`
        : f.kind === "bar" || f.kind === "kitchen"
          ? rect(0.25, 1.1, f.w - 0.5, 0.62, "cnt", 0.12) +
            rect(0.5, 1.2, 0.62, 0.42, "mac", 0.06) +
            [1, 2, 3, 4].map((i) => dot((f.w * (i + 0.4)) / 5, 0.62, 0.2, "sto")).join("") +
            [2, 3, 4].map((i) => dot((f.w * (i + 0.2)) / 5, 1.4, 0.09, "cup")).join("")
          : "";
  const textY = f.kind === "bar" || f.kind === "kitchen" ? f.h - 0.5 : f.h / 2;
  return `<g class="fx" transform="translate(${px(f.x)} ${px(f.y)})"><rect width="${px(f.w)}" height="${px(f.h)}" rx="5"/>${lines}<text class="fxt" x="${px(f.w / 2)}" y="${px(textY)}">${esc(text.fixtures[f.kind])}</text></g>`;
}

/** A window every 1.6 m or so on each outside wall of a room. */
function windowPath(floor: PlanFloor) {
  const W = floor.w * U;
  const H = floor.h * U;
  return floor.rooms
    .map((r) => {
      const out: string[] = [];
      const run = (len: number, at: (offset: number, length: number) => string) => {
        const k = Math.max(1, Math.floor((len - 0.5) / 1.6));
        const g = len / k;
        for (let i = 0; i < k; i++) out.push(at(g * (i + 0.5) - Math.min(0.5, g * 0.32), Math.min(1, g * 0.64)));
      };
      if (r.y < 0.01) run(r.w, (a, l) => `M${px(r.x + a)} 0h${px(l)}`);
      if (r.y + r.h > floor.h - 0.01) run(r.w, (a, l) => `M${px(r.x + a)} ${H}h${px(l)}`);
      if (r.x < 0.01) run(r.h, (a, l) => `M0 ${px(r.y + a)}v${px(l)}`);
      if (r.x + r.w > floor.w - 0.01) run(r.h, (a, l) => `M${W} ${px(r.y + a)}v${px(l)}`);
      return out.join("");
    })
    .join("");
}

/** Seats of a room in the state the view gives them, padded with "free". */
export function seatStates(room: PlanRoom, view: PlanView, count: number): SeatState[] {
  const given = view.seats?.[room.id];
  return Array.from({ length: count }, (_, i) => given?.[i] ?? "free");
}

function roomMarkup(r: PlanRoom, i: number, floor: PlanFloor, view: PlanView, text: PlanText, uid: string) {
  const info = KIND_INFO[r.kind];
  const { furniture, seats } = layoutRoom(r);
  const states = seatStates(r, view, seats.length);
  const seatSvg = seats.map((p, j) => seatMarkup(p, states[j]!, j)).join("");
  const kindName = text.kinds[r.kind];
  const name = r.name || kindName;
  const full = view.full?.has(r.id);
  const up = r.y > floor.h / 2;
  const dx = px(r.w / 2 - 0.42);
  const dy = px(up ? 0 : r.h);
  const dl = px(0.84);
  const classes = ["rm", info.dark ? "dk" : "", view.selected === r.id ? "sel" : "", view.selected && view.selected !== r.id && !view.edit ? "dim" : "", full ? "full" : "", view.bad?.has(r.id) ? "bad" : ""]
    .filter(Boolean)
    .join(" ");
  const aria = view.mini ? "" : ` role="button" tabindex="0" aria-label="${esc(`${name}, ${kindName}${full ? `, ${text.taken}` : ""}`)}"`;
  const handle = view.edit && view.selected === r.id ? `<g class="hn" data-h="1"><circle cx="${px(r.w)}" cy="${px(r.h)}" r="26" class="ho"/><circle cx="${px(r.w)}" cy="${px(r.h)}" r="10"/></g>` : "";
  return (
    `<g class="${classes}" data-r="${esc(r.id)}"${aria} transform="translate(${px(r.x)} ${px(r.y)})">` +
    `<rect class="bg" width="${px(r.w)}" height="${px(r.h)}" rx="4" style="fill:var(${info.fill})"/>` +
    `<rect class="tx" width="${px(r.w)}" height="${px(r.h)}" fill="url(#${uid}${FLOOR[r.kind]})"/>` +
    `<g class="fu">${furniture}${seatSvg}</g>` +
    `<path class="dr" d="M${dx} ${dy}h${dl}"/><path class="sw" d="M${dx} ${dy}v${up ? -dl : dl}a${dl} ${dl} 0 0 ${up ? 1 : 0} ${dl} ${up ? dl : -dl}"/>` +
    `<g class="lb" data-n="${i + 1}" data-t="${esc(name)}" data-c="${esc(view.counts?.[r.id] ?? "")}"></g>${handle}</g>`
  );
}

/** The whole floor as SVG markup. Names are escaped, so it is safe to put into the page. */
export function renderPlan(floor: PlanFloor, view: PlanView, text: PlanText, uid: string): string {
  const W = floor.w * U;
  const H = floor.h * U;
  const defs =
    `<defs><pattern id="${uid}pl" width="120" height="28" patternUnits="userSpaceOnUse"><path class="pt" d="M0 0H120M0 14H120M30 0V14M90 14V28"/></pattern>` +
    `<pattern id="${uid}ti" width="20" height="20" patternUnits="userSpaceOnUse"><path class="pt" d="M0 0H20M0 0V20"/></pattern>` +
    `<pattern id="${uid}gd" width="${U}" height="${U}" patternUnits="userSpaceOnUse"><path d="M${U} 0H0V${U}" class="gl"/></pattern></defs>`;
  const win = windowPath(floor);
  return (
    defs +
    `<rect class="fl" width="${W}" height="${H}" rx="6"/><rect width="${W}" height="${H}" rx="6" fill="url(#${uid}${view.edit ? "gd" : "pl"})"/>` +
    floor.fixtures.map((f) => fixtureMarkup(f, floor, text)).join("") +
    floor.rooms.map((r, i) => roomMarkup(r, i, floor, view, text, uid)).join("") +
    `<path class="wo" d="${win}"/><path class="wi" d="${win}"/>`
  );
}

/** How many seats a room draws, so a caller can size its state list. */
export const seatCount = (room: Pick<PlanRoom, "w" | "h" | "cap" | "kind">) => layoutRoom(room).seats.length;
