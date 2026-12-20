/** The eight kinds of room a space can have, as the floor plan names them. */
export const ROOM_KINDS = ["open", "lounge", "plounge", "pod", "meeting", "workshop", "event", "solo"] as const;
export type RoomKind = (typeof ROOM_KINDS)[number];

/** How a room is taken: pick a seat, ask for a number of places, or take the whole room. */
export type BookingStyle = "seat" | "spot" | "whole";

export type KindInfo = {
  unit: BookingStyle;
  /** places in a new room of this kind */
  cap: number;
  /** default size in metres, and the smallest allowed */
  size: [number, number];
  min: [number, number];
  /** default hourly price in dollars for a new room */
  price: number;
  /** floor colour token, see styles/tokens.css */
  fill: string;
  dark?: boolean;
  /** the size cannot be changed in the editor */
  fixed?: boolean;
  /** the owner confirms each booking */
  ask?: boolean;
};

export const KIND_INFO: Record<RoomKind, KindInfo> = {
  open: { unit: "seat", cap: 12, size: [8, 5], min: [3, 3], price: 3, fill: "--p-sand" },
  lounge: { unit: "spot", cap: 12, size: [6, 5], min: [3, 3], price: 2, fill: "--p-peach" },
  plounge: { unit: "spot", cap: 8, size: [6, 4], min: [3.5, 3], price: 6, fill: "--p-wine", dark: true },
  pod: { unit: "whole", cap: 1, size: [2, 2.75], min: [1.5, 2], price: 4, fill: "--p-green", fixed: true },
  meeting: { unit: "whole", cap: 6, size: [5, 4], min: [3, 3], price: 15, fill: "--p-orange" },
  workshop: { unit: "whole", cap: 16, size: [7, 6], min: [4, 4], price: 35, fill: "--p-yellow" },
  event: { unit: "whole", cap: 50, size: [10, 8], min: [6, 5], price: 120, fill: "--p-deep", dark: true, ask: true },
  solo: { unit: "whole", cap: 1, size: [2.5, 3.25], min: [2, 2.5], price: 7, fill: "--p-blue", fixed: true },
};

/** The names the database uses for the same eight kinds. */
export const DB_ROOM_TYPE: Record<RoomKind, string> = {
  open: "open_area",
  lounge: "shared_lounge",
  plounge: "private_lounge",
  pod: "zoom_pod",
  meeting: "meeting_room",
  workshop: "workshop_room",
  event: "event_hall",
  solo: "solo_room",
};

const FROM_DB = Object.fromEntries(Object.entries(DB_ROOM_TYPE).map(([kind, type]) => [type, kind])) as Record<string, RoomKind>;

export function kindFromDb(type: string): RoomKind {
  return FROM_DB[type] ?? "open";
}
