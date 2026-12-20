export type EventKind = "social" | "learn" | "talk" | "quiet";
export const EVENT_KINDS: EventKind[] = ["social", "learn", "talk", "quiet"];

/** One event as the events API sends it (the list also adds `day`). */
export type EventItem = {
  id: string;
  spaceSlug: string;
  spaceName: string;
  title: string;
  titleAr: string | null;
  description: string;
  descriptionAr: string | null;
  startsAt: string;
  endsAt: string;
  capacity: number;
  seatsTaken: number;
  seatsLeft: number;
  cancelled: boolean;
  kind: EventKind | null;
  coverUrl: string | null;
  hostName: string | null;
  schedule: { time: string; textEn: string; textAr: string }[] | null;
  city: { slug: string; nameEn: string; nameAr: string };
  myRsvp?: "going" | "cancelled" | null;
  day?: string;
};
