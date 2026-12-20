import type { Fixture } from "../features/spaces/floor-plan";
import type * as s from "./schema/index";

export type RoomType = (typeof s.roomTypeEnum.enumValues)[number];
export type SeedRoom = {
  type: RoomType;
  en: string;
  ar: string;
  x: number;
  y: number;
  w: number;
  d: number;
  capacity: number;
  mode?: "instant" | "approval";
  amenities?: string[];
};
export type SeedFloor = { en: string; ar: string; level: number; w: number; d: number; fixtures?: Fixture[]; rooms: SeedRoom[] };
export type Hours = { weekdays: number[]; opens: string; closes: string }[];
export type SeedSpace = {
  slug: string;
  owner: string;
  city: string;
  status: "approved" | "pending";
  mode: "instant" | "approval";
  address: string;
  lat: number;
  lng: number;
  en: [string, string];
  ar: [string, string];
  amenities: string[];
  floors: SeedFloor[];
  // Opening hours (weekday 0 is Sunday); the default is Monday to Friday 08:00-20:00 and Saturday 09:00-14:00.
  hours?: Hours;
  // Price level against the base rates: 0.8 is a cheaper city, 1.2 a dearer one.
  factor?: number;
};

export const fx = (kind: Fixture["kind"], x: number, y: number, width: number, depth: number): Fixture => ({ kind, x, y, width, depth, rotation: 0 });
