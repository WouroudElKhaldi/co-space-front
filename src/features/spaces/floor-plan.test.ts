import { describe, expect, it } from "vitest";
import { checkFloorPlan, fixturesSchema } from "./floor-plan";

const floor = { widthM: 20, depthM: 10 };

describe("checkFloorPlan", () => {
  it("accepts rooms that fit and only share an edge", () => {
    const problems = checkFloorPlan({
      floor,
      rooms: [
        { id: "a", x: 0, y: 0, width: 10, depth: 10 },
        { id: "b", x: 10, y: 0, width: 10, depth: 10 },
      ],
    });
    expect(problems).toEqual([]);
  });

  it("flags a room that leaves the floor", () => {
    const problems = checkFloorPlan({ floor, rooms: [{ id: "a", x: 15, y: 0, width: 6, depth: 4 }] });
    expect(problems).toEqual([{ code: "room_outside_floor", roomId: "a" }]);
  });

  it("flags a room with a negative position", () => {
    const problems = checkFloorPlan({ floor, rooms: [{ id: "a", x: -1, y: 0, width: 4, depth: 4 }] });
    expect(problems).toEqual([{ code: "room_outside_floor", roomId: "a" }]);
  });

  it("flags rooms that overlap", () => {
    const problems = checkFloorPlan({
      floor,
      rooms: [
        { id: "a", x: 0, y: 0, width: 8, depth: 8 },
        { id: "b", x: 7, y: 7, width: 5, depth: 3 },
      ],
    });
    expect(problems).toEqual([{ code: "rooms_overlap", roomIds: ["a", "b"] }]);
  });

  it("flags a fixture outside the floor", () => {
    const problems = checkFloorPlan({
      floor,
      rooms: [],
      fixtures: [{ kind: "door", x: 19.5, y: 0, width: 2, depth: 0.2, rotation: 0 }],
    });
    expect(problems).toEqual([{ code: "fixture_outside_floor", index: 0 }]);
  });
});

describe("fixturesSchema", () => {
  it("accepts a valid list and fills the rotation", () => {
    const parsed = fixturesSchema.parse([{ kind: "stairs", x: 1, y: 1, width: 2, depth: 3 }]);
    expect(parsed[0]?.rotation).toBe(0);
  });

  it("rejects an unknown kind and a zero size", () => {
    expect(fixturesSchema.safeParse([{ kind: "sofa", x: 0, y: 0, width: 1, depth: 1 }]).success).toBe(false);
    expect(fixturesSchema.safeParse([{ kind: "door", x: 0, y: 0, width: 0, depth: 1 }]).success).toBe(false);
  });
});
