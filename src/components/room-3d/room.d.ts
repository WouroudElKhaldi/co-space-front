export type RoomView = { az: number; pol: number; r: number; x: number; y: number; z: number; sx: number; sy: number };
export type RoomTag = { node: HTMLElement; at: [number, number, number]; id?: number };

export type RoomOptions = {
  /** draw a numbered button over each free desk */
  labels?: boolean;
  onPick?: (deskId: number) => void;
  onPerson?: (deskId: number, at: [number, number, number]) => void;
  onCat?: (at: [number, number, number]) => void;
  /** called while the sky changes: the page colour, and whether it is light */
  onBg?: (colour: string, light: boolean) => void;
  onReady?: () => void;
  /** 0 lightest to 3 best; picked from the device when left out */
  quality?: number;
  /** keep the drawing buffer so the canvas can be saved as an image */
  keep?: boolean;
};

export type Room = {
  tags: RoomTag[];
  view: (v: Partial<RoomView>) => void;
  hour: (h: number) => void;
  dark: (on: boolean) => void;
  select: (deskId: number) => void;
  occupy: (isTaken: (deskId: number) => boolean) => void;
  info: () => { level: number; frozen: boolean; calls: number; triangles: number; ratio: number };
  canvas: HTMLCanvasElement;
  snap: () => string;
};

/** Builds the 3D room inside `el`. Returns null when the device cannot draw it. */
export function createRoom(el: HTMLElement, options?: RoomOptions): Room | null;
