import type { RoomKind } from "./room-kinds";

export type FixtureKind = "stairs" | "lift" | "wc" | "bar" | "kitchen" | "door" | "plant";

/** Everything is in metres from the floor's top-left corner. */
export type PlanFixture = { kind: FixtureKind; x: number; y: number; w: number; h: number };

export type PlanRoom = {
  id: string;
  kind: RoomKind;
  x: number;
  y: number;
  w: number;
  h: number;
  /** places in the room */
  cap: number;
  /** already in the reader's language; empty means "use the kind's name" */
  name: string;
};

export type PlanFloor = { w: number; h: number; fixtures: PlanFixture[]; rooms: PlanRoom[] };

export type SeatState = "free" | "taken" | "mine";

/** What the drawing needs to know about the moment being looked at. */
export type PlanView = {
  /** the room that is open, the others fade */
  selected?: string | null;
  /** one entry per seat of each room, in seat order */
  seats?: Record<string, SeatState[]>;
  /** rooms that cannot be taken at this time */
  full?: ReadonlySet<string>;
  /** the small number beside a room's name, for example "6 free" */
  counts?: Record<string, string>;
  /** no names, no focus: a picture only */
  mini?: boolean;
  /** owner's editor: shows the grid and a resize handle */
  edit?: boolean;
  /** rooms that overlap or leave the floor */
  bad?: ReadonlySet<string>;
};

/** Words the drawing prints inside the picture. */
export type PlanText = {
  kinds: Record<RoomKind, string>;
  fixtures: Record<FixtureKind, string>;
  taken: string;
};
