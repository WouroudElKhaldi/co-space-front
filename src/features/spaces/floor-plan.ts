import { z } from "zod";

// Rules for a floor plan. Pure functions, so the owner's editor and the service use the same checks.
// All sizes are metres from the floor's top-left corner.

export const fixtureKinds = ["door", "stairs", "lift", "toilet", "kitchen", "plant", "window", "pillar"] as const;

export const fixtureSchema = z.object({
  kind: z.enum(fixtureKinds),
  x: z.number().min(0),
  y: z.number().min(0),
  width: z.number().positive(),
  depth: z.number().positive(),
  rotation: z.number().int().min(0).max(359).default(0),
});
export const fixturesSchema = z.array(fixtureSchema).max(200);
export type Fixture = z.infer<typeof fixtureSchema>;

export type Box = { x: number; y: number; width: number; depth: number };
export type PlanRoom = Box & { id: string };

export type PlanProblem =
  | { code: "room_outside_floor"; roomId: string }
  | { code: "rooms_overlap"; roomIds: [string, string] }
  | { code: "fixture_outside_floor"; index: number };

const EPSILON = 1e-9;

export const isInside = (box: Box, floor: { widthM: number; depthM: number }) =>
  box.x >= -EPSILON &&
  box.y >= -EPSILON &&
  box.x + box.width <= floor.widthM + EPSILON &&
  box.y + box.depth <= floor.depthM + EPSILON;

// Rooms that only share an edge do not overlap.
export const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width - EPSILON && b.x < a.x + a.width - EPSILON && a.y < b.y + b.depth - EPSILON && b.y < a.y + a.depth - EPSILON;

export function checkFloorPlan(input: {
  floor: { widthM: number; depthM: number };
  rooms: PlanRoom[];
  fixtures?: Fixture[];
}): PlanProblem[] {
  const problems: PlanProblem[] = [];
  for (const room of input.rooms) {
    if (!isInside(room, input.floor)) problems.push({ code: "room_outside_floor", roomId: room.id });
  }
  for (let i = 0; i < input.rooms.length; i++) {
    for (let j = i + 1; j < input.rooms.length; j++) {
      const a = input.rooms[i]!;
      const b = input.rooms[j]!;
      if (overlaps(a, b)) problems.push({ code: "rooms_overlap", roomIds: [a.id, b.id] });
    }
  }
  (input.fixtures ?? []).forEach((fixture, index) => {
    if (!isInside(fixture, input.floor)) problems.push({ code: "fixture_outside_floor", index });
  });
  return problems;
}
