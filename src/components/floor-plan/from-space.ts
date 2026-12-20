import { kindFromDb } from "./room-kinds";
import type { FixtureKind, PlanFloor } from "./types";

type ApiFloor = {
  widthM: number | string;
  depthM: number | string;
  fixtures: unknown[];
  rooms: { id: string; type: string; nameEn: string; nameAr: string | null; x: number | string; y: number | string; width: number | string; depth: number | string; capacity: number }[];
};

const FIXTURE: Record<string, FixtureKind> = { door: "door", stairs: "stairs", lift: "lift", toilet: "wc", wc: "wc", bar: "bar", kitchen: "kitchen", plant: "plant" };

/** Turns a floor as the space API sends it into what the drawing takes. */
export function toPlanFloor(floor: ApiFloor, locale: string): PlanFloor {
  const n = Number;
  return {
    w: n(floor.widthM),
    h: n(floor.depthM),
    fixtures: (floor.fixtures as Record<string, unknown>[]).flatMap((f) => {
      const kind = FIXTURE[String(f.kind)];
      return kind ? [{ kind, x: n(f.x), y: n(f.y), w: n(f.width), h: n(f.depth) }] : [];
    }),
    rooms: floor.rooms.map((r) => ({
      id: r.id,
      kind: kindFromDb(r.type),
      x: n(r.x),
      y: n(r.y),
      w: n(r.width),
      h: n(r.depth),
      cap: r.capacity,
      name: (locale === "ar" ? r.nameAr : r.nameEn) || r.nameEn,
    })),
  };
}
