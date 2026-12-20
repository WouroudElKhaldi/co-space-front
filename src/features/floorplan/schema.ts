import { z } from "zod";
import { fixturesSchema } from "@/features/spaces/floor-plan";

// What the owner's floor editor sends. Sizes are in metres, in steps of 0.25 (the editor's grid).
const quarter = (v: number) => Math.abs(v * 4 - Math.round(v * 4)) < 1e-6;
const metres = z.number().refine(quarter, "Use steps of 0.25 m");

const name = z.string().trim().min(1).max(80);

const seatInput = z.object({
  id: z.string().uuid().optional(),
  name,
  x: z.number().min(0),
  y: z.number().min(0),
  rotation: z.number().int().min(0).max(359).default(0),
  zone: z.string().trim().max(40).nullish(),
});

export const roomTypes = ["open_area", "shared_lounge", "private_lounge", "zoom_pod", "meeting_room", "workshop_room", "event_hall", "solo_room"] as const;

const roomInput = z
  .object({
    id: z.string().uuid().optional(),
    type: z.enum(roomTypes),
    nameEn: name,
    nameAr: name,
    x: metres.pipe(z.number().min(0)),
    y: metres.pipe(z.number().min(0)),
    width: metres.pipe(z.number().positive()),
    depth: metres.pipe(z.number().positive()),
    capacity: z.number().int().min(1).max(500),
    bookingUnit: z.enum(["seat", "whole"]),
    bookingMode: z.enum(["instant", "approval"]).nullish(),
    active: z.boolean().default(true),
    amenities: z.array(z.string().max(40)).max(30).default([]),
    rates: z
      .array(z.object({ unit: z.enum(["hour", "day", "month"]), priceCents: z.number().int().min(0).max(100_000_000) }))
      .max(3)
      .default([])
      .refine((rates) => new Set(rates.map((r) => r.unit)).size === rates.length, "One price per unit"),
    // Only for a seat room. Without it the seats are laid out in a grid.
    seats: z.array(seatInput).max(500).optional(),
  })
  .superRefine((room, ctx) => {
    if (room.type === "solo_room" && room.capacity !== 1) ctx.addIssue({ code: "custom", path: ["capacity"], message: "A solo room holds one person" });
    if (room.seats?.length && room.bookingUnit !== "seat") ctx.addIssue({ code: "custom", path: ["seats"], message: "Only a seat room has seats" });
  });

export const saveFloorBody = z
  .object({
    // The version the editor loaded. Required to change an existing floor; ignored when adding a floor.
    version: z.number().int().min(1).optional(),
    nameEn: name,
    nameAr: name,
    level: z.number().int().min(-10).max(100),
    sortOrder: z.number().int().min(0).max(100).default(0),
    widthM: metres.pipe(z.number().positive().max(500)),
    depthM: metres.pipe(z.number().positive().max(500)),
    fixtures: fixturesSchema.default([]),
    rooms: z.array(roomInput).max(100),
  });
// Unknown keys are dropped, not refused, so what GET /studio/spaces/:slug/floors returns can be sent back as it is.
export type SaveFloorBody = z.infer<typeof saveFloorBody>;
export type RoomInput = SaveFloorBody["rooms"][number];
