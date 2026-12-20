import type { SpacePhoto } from "./types";

export type DetailSeat = { id: string; name: string; x: number; y: number; rotation: number; zone: string | null };
export type DetailRoom = {
  id: string;
  type: string;
  nameEn: string;
  nameAr: string | null;
  x: number | string;
  y: number | string;
  width: number | string;
  depth: number | string;
  capacity: number;
  bookingUnit: "seat" | "whole";
  bookingMode: "instant" | "request" | null;
  amenities: { slug: string; nameEn: string; nameAr: string }[];
  rates: { unit: "hour" | "day" | "month"; priceCents: number; currency: string }[];
  resources: DetailSeat[];
  images: (SpacePhoto & { id: string; roomId: string | null })[];
};
export type DetailFloor = { id: string; nameEn: string; nameAr: string | null; level: number; widthM: number | string; depthM: number | string; fixtures: unknown[]; rooms: DetailRoom[] };

export type SpaceDetail = {
  slug: string;
  status: string;
  bookingMode: "instant" | "request";
  address: string;
  lat: number;
  lng: number;
  phone: string | null;
  email: string | null;
  timezone: string;
  city: { slug: string; nameEn: string; nameAr: string };
  translations: { locale: string; name: string; description: string }[];
  amenities: { slug: string; nameEn: string; nameAr: string; icon: string }[];
  houseRules: { locale: string; text: string; position: number }[];
  openingHours: { weekday: number; opensAt: string; closesAt: string }[];
  gallery: (SpacePhoto & { id: string; roomId: string | null })[];
  floors: DetailFloor[];
  rating: { average: number; count: number };
};
