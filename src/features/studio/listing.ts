import type { IconName } from "@/components/ui/icon";

/** The screens of listing a space, in order. The last one checks everything and sends it to the team. */
export const LISTING_STEPS = ["where", "describe", "photos", "rooms", "hours", "booking", "contact", "publish"] as const;
export type ListingStep = (typeof LISTING_STEPS)[number];

export const STEP_ICON: Record<ListingStep, IconName> = { where: "map", describe: "list", photos: "photo", rooms: "grid", hours: "sun", booking: "ticket", contact: "user", publish: "check" };

export const CITY_CENTRE = {
  beirut: [33.8938, 35.5018],
  tripoli: [34.4367, 35.8497],
  byblos: [34.123, 35.6519],
  batroun: [34.2553, 35.6586],
} as const;
export type City = keyof typeof CITY_CENTRE;
export const CITIES = Object.keys(CITY_CENTRE) as City[];

/** A space as the studio API returns it for editing. */
export type Listing = {
  slug: string;
  status: "draft" | "pending" | "approved" | "rejected" | "archived";
  name: string;
  nameAr: string;
  description: string;
  descriptionAr: string;
  citySlug: City;
  address: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  email: string | null;
  bookingMode: "instant" | "approval";
  openingHours: { weekday: number; opensAt: string; closesAt: string }[];
  photos: { id: string; url: string }[];
  steps: { key: Exclude<ListingStep, "publish">; done: boolean }[];
  ready: boolean;
};

export type Sent<T> = { ok: true; body: T } | { ok: false; status: number; message: string | null };

/** Calls the API and hands back either the answer or the server's own words for what went wrong. */
export async function send<T = unknown>(url: string, method = "GET", body?: unknown): Promise<Sent<T>> {
  const form = body instanceof FormData;
  const res = await fetch(url, { method, ...(body === undefined ? {} : form ? { body } : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) }).catch(() => null);
  const data = (await res?.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  return res?.ok ? { ok: true, body: data as T } : { ok: false, status: res?.status ?? 0, message: data?.error?.message ?? null };
}

/** Phone photos are often far over the upload limit, so each one is made smaller in the browser first. */
export async function shrink(file: File, longest = 2000): Promise<Blob> {
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, longest / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * k);
  canvas.height = Math.round(picture.height * k);
  canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error("photo"))), "image/jpeg", 0.84));
}
