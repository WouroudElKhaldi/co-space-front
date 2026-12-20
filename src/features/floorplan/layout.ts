export type Box = { x: number; y: number; width: number; depth: number };

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Spreads `count` seats evenly in a grid inside a room. Positions are metres from the floor's top-left corner. */
export function seatGrid(room: Box, count: number): { x: number; y: number }[] {
  if (count <= 0) return [];
  const cols = Math.max(1, Math.ceil(Math.sqrt((count * room.width) / room.depth)));
  const rows = Math.ceil(count / cols);
  return Array.from({ length: count }, (_, i) => ({
    x: round2(room.x + ((i % cols) + 0.5) * (room.width / cols)),
    y: round2(room.y + (Math.floor(i / cols) + 0.5) * (room.depth / rows)),
  }));
}

export const centre = (room: Box) => ({ x: round2(room.x + room.width / 2), y: round2(room.y + room.depth / 2) });
