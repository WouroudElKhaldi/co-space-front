export type SpacePhoto = { url: string; altEn: string | null; altAr: string | null };

/** One space as the list API sends it. */
export type SpaceItem = {
  slug: string;
  name: string;
  description: string;
  address: string;
  lat: number;
  lng: number;
  city: { slug: string; nameEn: string; nameAr: string };
  fromPriceCents: number | null;
  currency: string;
  roomTypes: string[];
  rating: { average: number; count: number };
  cover: SpacePhoto | null;
  photos: SpacePhoto[];
  busyToday: { hour: number; busy: number }[];
};

export const altOf = (p: SpacePhoto, locale: string) => (locale === "ar" ? p.altAr : p.altEn) ?? p.altEn ?? "";
/** Prices read the same in both languages: $2.50. */
export const money = (cents: number, currency: string, _locale?: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency, currencyDisplay: "narrowSymbol", maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
